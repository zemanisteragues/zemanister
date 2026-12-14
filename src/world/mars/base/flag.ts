/**
 * The flag a visitor plants on their first landing.
 *
 * Until it is planted nothing stands here but its beacon pad. Planting raises it out of the
 * ground (it simply appears with reduced motion); from then on it is a flag like any other:
 * solid, and it snaps if the rover rams it. Whether it has been planted is the caller's to
 * remember. It is drawn with materials the scene already draws, so showing it for the first
 * time compiles nothing.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { breakLive } from '../../breakage';
import type { BreakableHandle, GameContext } from '../../../types';
import { KIT } from './layout';
import { Sculpt } from './sculpt';
import { boxForCap, LabelBatch, type AtlasEntry } from './signage';

const HEIGHT = 5.4;
const CLOTH = { width: 2.0, drop: 1.25 } as const;
/** Seconds it takes to rise. */
const RISE = 1.5;

export interface PlantedFlag {
  readonly object: THREE.Group;
  readonly planted: boolean;
  /** Stand it up. `animate` false (or reduced motion) puts it there at once. */
  plant(animate: boolean): void;
  update(dt: number): void;
  /** Put it back up if it lies broken. */
  restore(): void;
  dispose(): void;
}

export interface FlagOptions {
  x: number;
  z: number;
  /** The cloth flies to the right of this heading (the flag's own +X). */
  heading: number;
  color: string;
  /** The emblem on the cloth, from the base's text atlas, and the material that draws that atlas. */
  emblem: AtlasEntry;
  lettering: THREE.Material;
  /** The lit, vertex-coloured material everything solid here is drawn with. */
  paint: THREE.Material;
  /** Where its meshes hang: the base's own group, so they belong to Mars. */
  parent: THREE.Object3D;
}

export function makePlantedFlag(ctx: GameContext, opts: FlagOptions): PlantedFlag {
  const H = HEIGHT;
  const { width: w, drop } = CLOTH;
  const top = H - 0.22;
  const x0 = 0.1;

  const s = new Sculpt();
  s.box(0.46, 0.16, 0.46, KIT.dark, { p: [0, 0.08, 0] });
  s.box(0.34, 0.2, 0.56, KIT.dust, { p: [0.17, 0.26, 0.05], r: [0, 0.4, 0.1] });
  s.box(0.34, 0.2, 0.56, KIT.shade, { p: [-0.15, 0.26, -0.04], r: [0, -0.7, -0.08] });
  s.cyl(0.045, 0.065, H - 0.16, 6, KIT.white, { p: [0, 0.16 + (H - 0.16) / 2, 0] });
  s.ball(0.1, 6, 4, KIT.amber, { p: [0, H + 0.07, 0] });
  // Held out on a rod: the air here is too thin to fly it.
  s.box(w + x0 + 0.1, 0.05, 0.05, KIT.steel, { p: [(w + x0 + 0.1) / 2, top + 0.035, 0] });
  s.box(w, drop, 0.03, opts.color, { p: [x0 + w / 2, top - drop / 2, 0] });
  s.box(0.16, drop, 0.04, KIT.white, { p: [x0 + 0.08, top - drop / 2, 0] });
  s.box(w, 0.07, 0.05, KIT.dark, { p: [x0 + w / 2, top - drop + 0.035, 0] });
  // A little of what blows about has already settled on it.
  s.dust(KIT.dust, (_x, y, _z, ny) => 0.05 + 0.3 * Math.max(0, 1 - y / 1.2) + 0.12 * Math.max(0, ny));
  const geometry = s.build();
  const pole = new THREE.Mesh(geometry, opts.paint);
  pole.castShadow = true;
  pole.receiveShadow = true;

  // The emblem reads the right way round from both sides.
  const print = new LabelBatch();
  const height = Math.min(boxForCap(drop * 0.52), (w - 0.6) / opts.emblem.aspect);
  for (const face of [-1, 1]) {
    print.add(opts.emblem, { at: [x0 + w / 2 + 0.06, top - drop / 2, face * 0.03], right: [face, 0, 0], up: [0, 1, 0], height, color: KIT.dark });
  }
  const printGeometry = print.build();
  const emblem = new THREE.Mesh(printGeometry, opts.lettering);

  const group = new THREE.Group();
  group.name = 'base-flag';
  group.add(pole, emblem);
  group.position.set(opts.x, -(H + 0.6), opts.z);
  group.rotation.y = opts.heading;
  group.visible = false;
  opts.parent.add(group);

  let planted = false;
  /** Seconds left of the rise; 0 once it stands. */
  let rising = 0;
  let colliders: RAPIER.Collider[] = [];
  let handle: BreakableHandle | null = null;

  const stand = (): void => {
    group.position.y = 0;
    rising = 0;
    if (colliders.length > 0) return;
    colliders = [
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(H / 2, 0.09), { position: { x: opts.x, y: H / 2, z: opts.z }, friction: 0.8 }),
      ctx.physics.addStaticBox({ x: opts.x, y: 0.1, z: opts.z }, { x: 0.23, y: 0.1, z: 0.23 }, opts.heading),
    ];
    handle = breakLive(ctx, group, {
      kind: 'post',
      colliders,
      radius: 0.3,
      height: H,
      mass: 10,
      // The pole, and the cloth as a thin slab that it comes to rest on.
      shapes: () => [
        ctx.rapier.ColliderDesc.cylinder(H / 2 - 0.2, 0.07).setTranslation(0, H / 2 + 0.2, 0),
        ctx.rapier.ColliderDesc.cuboid(w / 2, drop / 2, 0.04).setTranslation(x0 + w / 2, top - drop / 2, 0),
      ],
      middle: H / 2,
    });
  };

  return {
    object: group,
    get planted() {
      return planted;
    },
    plant(animate) {
      if (planted) return;
      planted = true;
      group.visible = true;
      if (animate && !ctx.reducedMotion) rising = RISE;
      else stand();
    },
    update(dt) {
      if (rising <= 0) return;
      rising = Math.max(0, rising - dt);
      // Fast at first, easing into place.
      const t = 1 - rising / RISE;
      const eased = 1 - (1 - t) * (1 - t) * (1 - t);
      group.position.y = -(H + 0.6) * (1 - eased);
      if (rising === 0) stand();
    },
    restore() {
      if (handle?.broken) handle.restore();
    },
    dispose() {
      handle?.remove();
      handle = null;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders = [];
      group.removeFromParent();
      geometry.dispose();
      printGeometry.dispose();
    },
  };
}

/**
 * What stands out in the dune field besides the samples: survey poles on the crests (thin
 * masts that break), half-buried rocks, the old survey gear and the ruts that lead out to it.
 * Rocks and gear are solid landmarks and stand clear of every leg of the loop (see layout.ts).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, WORLDS } from '../../../config';
import { glow } from '../../materials';
import { Sculpt, addStaticColliders, asProp, breakable, makeBoulders, makeRock, makeSupplyPod, painted, type PropSet, type RockTones } from '../../props';
import type { BreakableHandle, GameContext } from '../../../types';
import type { CampBatch } from './batch';
import { PLATE, POLES, ROCKS, WRECK, ZONE } from './layout';

export interface Field {
  /** Where the poles ended up (the crest ones were moved onto their ridge). */
  readonly poles: readonly { x: number; z: number }[];
  /** Stand every broken pole up again. The breakables service only does that for the camp. */
  restore(): void;
  dispose(): void;
}

const POLE_HEIGHT = 4.6;

/** A survey pole: banded mast, a diamond board and a small light on top. */
function poleParts(color: string): { body: THREE.BufferGeometry; lamp: THREE.BufferGeometry } {
  const s = new Sculpt();
  const H = POLE_HEIGHT;
  s.cyl(0.2, 0.26, 0.12, 6, PALETTE.trim, { p: [0, 0.06, 0] });
  s.cyl(0.04, 0.06, H, 5, PALETTE.hull, { p: [0, H / 2, 0] });
  for (const h of [1.1, 2.2, 3.3]) s.cyl(0.075, 0.075, 0.34, 5, PALETTE.accent, { p: [0, h, 0] });
  // The board is seen from both sides: two thin plates back to back, turned on a corner.
  s.box(0.5, 0.5, 0.05, color, { p: [0, H - 0.62, 0], r: [0, 0, Math.PI / 4] });
  s.box(0.3, 0.3, 0.07, PALETTE.hull, { p: [0, H - 0.62, 0], r: [0, 0, Math.PI / 4] });
  s.cyl(0.07, 0.05, 0.1, 5, PALETTE.trim, { p: [0, H + 0.02, 0] });
  const lamp = new THREE.OctahedronGeometry(0.13, 0);
  lamp.translate(0, H + 0.2, 0);
  return { body: s.build(), lamp };
}

/** The highest point of the ground on the line x = const within `span` metres of z. */
function crestNear(ctx: GameContext, x: number, z: number, span = 5): number {
  let best = z;
  let top = -Infinity;
  for (let d = -span; d <= span; d += 0.25) {
    const h = ctx.terrain.heightAt(x, z + d);
    if (h > top) {
      top = h;
      best = z + d;
    }
  }
  return best;
}

export function buildField(ctx: GameContext, props: PropSet, batch: CampBatch): Field {
  const color = ZONE.color;
  const tones: RockTones = { base: WORLDS.mars.ground.rock, dark: WORLDS.mars.ground.rockDark, dust: PALETTE.sand };
  const colliders: RAPIER.Collider[] = [];

  /* ---------------------------------------------------------------- poles */

  const parts = poleParts(color);
  const makePole = (): THREE.Group => {
    const group = new THREE.Group();
    group.add(painted(parts.body), new THREE.Mesh(parts.lamp, glow(color, 1.8)));
    asProp(group, 'survey-pole', [
      { shape: 'cylinder', halfHeight: POLE_HEIGHT / 2, radius: 0.09, at: [0, POLE_HEIGHT / 2, 0] },
      { shape: 'box', half: [0.2, 0.06, 0.2], at: [0, 0.06, 0] },
    ]);
    return breakable(group, {
      kind: 'post',
      mass: 7,
      radius: 0.26,
      height: POLE_HEIGHT,
      // The mast, and the board as a slab so it comes to rest on its flat.
      shapes: [
        { shape: 'box', half: [0.06, POLE_HEIGHT / 2, 0.06], at: [0, POLE_HEIGHT / 2, 0] },
        { shape: 'box', half: [0.3, 0.3, 0.04], at: [0, POLE_HEIGHT - 0.62, 0] },
      ],
    });
  };
  const spots = POLES.map((pole, i) => ({ x: pole.x, z: pole.crest ? crestNear(ctx, pole.x, pole.z) : pole.z, heading: 0.4 + i * 1.1 }));
  const row = props.row(makePole, spots);
  // Thin masts far from the camp: their hair-line shadows are not worth a draw call.
  row.object.traverse((node) => {
    node.castShadow = false;
  });
  const handles: readonly BreakableHandle[] = row.handles;

  /* ---------------------------------------------------------------- rocks */

  for (const rock of ROCKS) {
    const prop = rock.pile ? makeBoulders({ seed: rock.seed, size: rock.size * 0.62, tones }) : makeRock({ size: rock.size, seed: rock.seed, tones });
    batch.take(props.place(prop, { x: rock.x, z: rock.z, heading: rock.seed * 1.3 }));
  }

  /* ----------------------------------------------------------- the old gear */

  // A supply pod that came down hard long ago: on its side, half under the sand.
  const ground = ctx.terrain.heightAt(WRECK.x, WRECK.z);
  const pod = makeSupplyPod({ color: PALETTE.accent3 });
  pod.position.set(WRECK.x, ground - 0.3, WRECK.z);
  pod.rotation.set(0.62, 0.9, 0.2);
  pod.scale.setScalar(1.5);
  props.add(pod);
  colliders.push(...addStaticColliders(ctx, pod));
  batch.take(pod);

  // The survey tripod it carried, still standing beside it, crooked, and the drift against both.
  const s = batch.solid;
  const tx = WRECK.x + 3.1;
  const tz = WRECK.z + 1.2;
  const ty = ctx.terrain.heightAt(tx, tz);
  s.push({ p: [tx, ty - 0.1, tz], r: [0.08, 0.5, -0.12] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    s.beam([Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95], [Math.cos(a) * 0.12, 2.3, Math.sin(a) * 0.12], 0.09, 0.09, PALETTE.trimLight);
  }
  s.cyl(0.2, 0.2, 0.16, 6, PALETTE.trim, { p: [0, 2.34, 0] });
  s.cyl(0.035, 0.05, 1.5, 4, PALETTE.hullShade, { p: [0, 3.1, 0] });
  s.box(0.5, 0.34, 0.3, PALETTE.hull, { p: [0, 2.62, 0] });
  s.box(0.16, 0.16, 0.34, PALETTE.trim, { p: [0, 2.62, 0.2] });
  s.pop();
  const sand = WORLDS.mars.ground.sand ?? PALETTE.sand;
  s.cyl(0.2, 2.4, 0.5, 7, sand, { p: [WRECK.x - 0.9, ground + 0.05, WRECK.z + 0.7] });
  s.cyl(0.15, 1.3, 0.3, 6, sand, { p: [tx - 0.4, ty + 0.02, tz - 0.5] });
  const tripod = asProp(new THREE.Group(), 'old-tripod', [{ shape: 'box', half: [0.6, 1.2, 0.6], at: [0, 1.2, 0] }]);
  props.place(tripod, { x: tx, z: tz, heading: 0.5 });

  /* ------------------------------------------------------------ old tracks */

  // The ruts of whatever brought the gear out here, from the apron to where it stopped: two
  // strips laid on the ground as it lies, in the dark of the ground under the sand, drifted
  // over here and there. Flat paint in the camp's own mesh: no draw call and no collider.
  const from = { x: PLATE.x + 7, z: PLATE.z - 2.5 };
  const via = { x: WRECK.x - 1, z: PLATE.z - 3 };
  const to = { x: WRECK.x + 0.8, z: WRECK.z + 4 };
  const STEPS = 76;
  const line: [number, number][] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const a = (1 - t) ** 2;
    const b = 2 * t * (1 - t);
    const c = t * t;
    line.push([a * from.x + b * via.x + c * to.x, a * from.z + b * via.z + c * to.z]);
  }
  for (const side of [-1, 1]) {
    const corners: number[] = [];
    const faces: number[] = [];
    line.forEach(([x, z], i) => {
      const [px, pz] = line[Math.max(0, i - 1)];
      const [nx, nz] = line[Math.min(STEPS, i + 1)];
      const length = Math.hypot(nx - px, nz - pz) || 1;
      // Across the direction of travel.
      const ax = (nz - pz) / length;
      const az = -(nx - px) / length;
      // The ruts thin out to nothing at both ends.
      const width = 0.36 * Math.min(1, i / 6, (STEPS - i) / 6);
      for (const edge of [-1, 1]) {
        const ex = x + ax * (side * 0.95 + (edge * width) / 2);
        const ez = z + az * (side * 0.95 + (edge * width) / 2);
        corners.push(ex, ctx.terrain.heightAt(ex, ez) + 0.045, ez);
      }
      // A stretch in nine is drifted over, not the same ones on both sides.
      if (i < STEPS && (i + (side > 0 ? 4 : 0)) % 9 !== 0) faces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    });
    const rut = new THREE.BufferGeometry();
    rut.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    rut.setIndex(faces);
    rut.computeVertexNormals();
    // Wound either way round it must face up.
    batch.flat.add(rut, WORLDS.mars.ground.groundDark, undefined, rut.getAttribute('normal').getY(2) < 0);
  }

  return {
    poles: spots,
    restore() {
      for (const handle of handles) if (handle.broken) handle.restore();
    },
    dispose() {
      // The row's own handles and colliders go with the PropSet.
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      parts.body.dispose();
      parts.lamp.dispose();
    },
  };
}

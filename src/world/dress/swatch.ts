/**
 * The kit's programs, parked: one small hidden object for every way the kit draws.
 *
 * A place that is built in the background must draw with shader programs its world has
 * already drawn (the first draw of a new one is a stall of a tenth of a second and more).
 * Everything the dress kit hands out (toned rocks, deck pieces, chapter boards, the port)
 * draws with the programs below and with nothing else. `parkKit` hangs one hidden swatch per
 * program under a world's group, so the loader's prewarm compiles them with the world, also
 * on a world whose pack draws none of them at load. `dressWorld` and `makePort` call it; a
 * pack that uses neither calls it once in `WorldPack.build`.
 *
 *   painted    the kit's paint: lit, vertex-coloured (a mesh, instanced, instanced with a colour each)
 *   lit        `glow()`: self-lit, one colour (a mesh, instanced, instanced with a colour each)
 *   batch      self-lit with vertex colours (the scatter's sector lights; a mesh, instanced)
 *   light      `holo()`: additive (a mesh, with vertex colours, and that instanced with a colour each)
 *   halo       the lamp's sprite
 *   text       labels and card panels: opaque and transparent
 *
 * NOT here, so do not use them in a place built in the background: additive light instanced
 * without vertex colours, and the sector lights instanced with a colour each.
 */
import * as THREE from 'three';
import { glow, holo } from '../materials';
import { makeLampPost, paintMaterial } from '../props';
import { makeLabel } from '../text';
import type { GameContext } from '../../types';

export interface KitSwatch {
  readonly object: THREE.Group;
  dispose(): void;
}

/** The swatch under each parent, and how many askers still hold it. */
const parked = new WeakMap<THREE.Object3D, { swatch: KitSwatch; holders: number }>();

/**
 * Park the kit's programs under `parent` (default: `ctx.scene`, which inside a pack is the
 * world's group, and inside a site the site's). Asked twice for one parent it answers with
 * the swatch that is there; the swatch goes when everyone who asked has disposed of it.
 */
export function parkKit(ctx: GameContext, parent: THREE.Object3D = ctx.scene): KitSwatch {
  const existing = parked.get(parent);
  if (existing) {
    existing.holders++;
    return held(parent, existing.swatch);
  }

  const group = new THREE.Group();
  group.name = 'kit-swatch';
  group.visible = false;
  // Far under the ground: should anything ever show it, it is still out of sight. And not the
  // far-cull's to show or hide.
  group.position.y = -60;
  group.userData.selfCulled = true;
  const owned: { dispose(): void }[] = [];

  // The same attributes as the kit's merged geometry: position, normal, colour.
  const chip = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  chip.setAttribute('color', new THREE.BufferAttribute(new Float32Array(chip.getAttribute('position').count * 3).fill(1), 3));
  chip.deleteAttribute('uv');
  owned.push(chip);

  const paint = paintMaterial();
  const lit = glow('#ffffff', 1);
  const batch = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const pool = holo('#ffffff', 0.3).clone();
  pool.vertexColors = true;
  owned.push(batch, pool);

  const mesh = (material: THREE.Material, cast: boolean): void => {
    const item = new THREE.Mesh(chip, material);
    item.castShadow = item.receiveShadow = cast;
    group.add(item);
  };
  const instanced = (material: THREE.Material, colors: boolean, cast: boolean): void => {
    const item = new THREE.InstancedMesh(chip, material, 1);
    item.setMatrixAt(0, new THREE.Matrix4());
    if (colors) item.setColorAt(0, new THREE.Color(1, 1, 1));
    item.castShadow = item.receiveShadow = cast;
    group.add(item);
    owned.push(item);
  };

  mesh(paint, true);
  instanced(paint, false, true);
  instanced(paint, true, true);
  mesh(lit, false);
  instanced(lit, false, false);
  instanced(lit, true, false);
  mesh(batch, false);
  instanced(batch, false, false);
  mesh(holo('#ffffff', 0.3), false);
  mesh(pool, false);
  instanced(pool, true, false);

  // A lamp post brings the halo sprite; two labels bring both kinds of text.
  group.add(makeLampPost({ height: 1, pool: false }));
  for (const plate of [true, false]) {
    const label = makeLabel('·', { plate, height: 0.1, fontSize: 16 });
    group.add(label.object);
    owned.push(label);
  }

  parent.add(group);
  const swatch: KitSwatch = {
    object: group,
    dispose() {
      group.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
  parked.set(parent, { swatch, holders: 1 });
  return held(parent, swatch);
}

/** One asker's hold on a parent's swatch: its `dispose` lets go once, and the last one takes the swatch down. */
function held(parent: THREE.Object3D, swatch: KitSwatch): KitSwatch {
  let released = false;
  return {
    object: swatch.object,
    dispose() {
      if (released) return;
      released = true;
      const entry = parked.get(parent);
      if (!entry || entry.swatch !== swatch) return;
      if (--entry.holders > 0) return;
      parked.delete(parent);
      swatch.dispose();
    },
  };
}

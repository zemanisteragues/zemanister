/**
 * The rings as they are drawn. The terrain makes the three bands solid and draws a plain slab
 * for each; here those slabs are hidden and the bands are drawn as what they are: ringlets,
 * hundreds of metres of fine concentric lanes of ice in slightly different tones, like the
 * grooves of a record (which is what the visitor plays them as).
 *
 *  - the main band: bright ice, the widest lanes;
 *  - the outer band: a shade greyer;
 *  - the inner band: dusky and half see-through, so the planet's lower half and the stars
 *    show through the ice under the wheels;
 *  - the planet's shadow: where a band passes behind the globe (seen from the sun) its ice is
 *    painted dark and blue, so the ring runs into the night there and comes out again;
 *  - a rim under every edge, so a band reads as a slab of ice and not as a sheet of paper.
 *
 * Drawn only: the terrain's colliders carry the rover. Three draw calls (the two opaque bands
 * and their rims in one mesh, the inner band in another, its rims in the first).
 */
import * as THREE from 'three';
import type { GameContext, System } from '../../../types';
import { paintMaterial } from '../../../world/props';
import { BANDS } from '../ground';
import { CX, CZ, TAU, eclipse } from './layout';

/** A lane of one tone: where it ends (metres from the centre) and its colour. */
type Lane = readonly [number, string];

/** The ringlets of each band, from its inner edge outwards. Thin dark lanes are the "grooves". */
const LANES: Record<keyof typeof BANDS, readonly Lane[]> = {
  inner: [
    [150.9, '#a59c8a'],
    [153.6, '#8f8676'],
    [154.3, '#746c5e'],
    [157.8, '#958c7b'],
    [158.5, '#787062'],
    [161.1, '#8a8171'],
    [162, '#a59c8a'],
  ],
  main: [
    [169, '#fbf7ec'],
    [171.4, '#efe8d7'],
    [172, '#d6cdb8'],
    [175.6, '#f4eee0'],
    [176.2, '#dad2be'],
    [180.4, '#f0ead9'],
    [181, '#d3cab5'],
    [185, '#f5efe1'],
    [185.6, '#d8cfbb'],
    [189.8, '#eee7d5'],
    [190.4, '#d4cbb6'],
    [194, '#f3ecdd'],
    [194.6, '#dbd3bf'],
    [197, '#ece5d3'],
    [198, '#fbf7ec'],
  ],
  outer: [
    [207.9, '#ebe5d6'],
    [210.6, '#d9d2c0'],
    [211.2, '#bfb7a3'],
    [215.2, '#ddd6c5'],
    [215.8, '#c2baa6'],
    [219.6, '#d6cfbd'],
    [220.2, '#bdb5a1'],
    [224.1, '#dad3c1'],
    [225, '#ebe5d6'],
  ],
};

/** Depth of the rim drawn under each edge, metres (the slab's own thickness). */
const RIM = 0.8;
const RIM_COLOR: Record<keyof typeof BANDS, string> = { inner: '#5f584c', main: '#b9b19d', outer: '#a39b88' };
/** What the planet's shadow leaves of the ice: a deep blue dusk, not black, so the band's edge can still be seen. */
const NIGHT = new THREE.Color('#2a3350');

class Builder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly index: number[] = [];
  private readonly tone = new THREE.Color();
  private readonly out = new THREE.Color();

  constructor(private readonly around: number) {}

  /** One circle of vertices at `radius` and height `y`, in `color` as the planet's shadow leaves it. Returns its first index. */
  private circle(radius: number, y: number, color: string, up: boolean): number {
    const first = this.positions.length / 3;
    this.tone.set(color);
    for (let i = 0; i < this.around; i++) {
      const a = (i / this.around) * TAU;
      const x = Math.sin(a) * radius;
      const z = -Math.cos(a) * radius;
      const dark = eclipse(CX + x, CZ + z, 6);
      // A slow drift of brightness round the ring, so 1100 m of ice is not one flat tone.
      const drift = 0.97 + 0.03 * Math.sin(a * 7 + radius * 0.21) + 0.02 * Math.sin(a * 19 - radius * 0.13);
      this.out.copy(this.tone).multiplyScalar(drift).lerp(NIGHT, dark * 0.86);
      this.positions.push(x, y, z);
      if (up) this.normals.push(0, 1, 0);
      else this.normals.push(Math.sin(a), 0, -Math.cos(a));
      this.colors.push(this.out.r, this.out.g, this.out.b);
    }
    return first;
  }

  /**
   * Join two circles into a strip of quads. As given, a strip between an upper and a lower
   * circle faces the planet; `flip` turns it to face away (and a flat strip, inner circle
   * first, to face up).
   */
  private strip(a: number, b: number, flip: boolean): void {
    for (let i = 0; i < this.around; i++) {
      const j = (i + 1) % this.around;
      if (flip) this.index.push(a + i, a + j, b + i, a + j, b + j, b + i);
      else this.index.push(a + i, b + i, a + j, a + j, b + i, b + j);
    }
  }

  /** The lanes of one band, facing up. */
  lanes(from: number, lanes: readonly Lane[]): void {
    let inner = from;
    for (const [outer, color] of lanes) {
      this.strip(this.circle(inner, 0, color, true), this.circle(outer, 0, color, true), true);
      inner = outer;
    }
  }

  /** The rim under an edge: facing the planet on an inner edge, away from it on an outer one. */
  rim(radius: number, color: string, outward: boolean): void {
    const top = this.circle(radius, 0, color, false);
    const bottom = this.circle(radius, -RIM, color, false);
    this.strip(top, bottom, outward);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.index);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export interface Rings extends System {
  readonly object: THREE.Group;
}

export function createRings(ctx: GameContext): Rings {
  const detail = ctx.quality.settings.detail;
  // Facets 4.5 m long on the main band at the high tier, 9.6 m at the low: the curve of the
  // band's edge and the edge of the planet's shadow are what they have to carry.
  const around = detail >= 0.9 ? 256 : detail >= 0.6 ? 176 : 120;

  const group = new THREE.Group();
  group.name = 'saturn-rings';
  group.position.set(CX, 0, CZ);
  group.matrixAutoUpdate = false;
  group.updateMatrix();
  // 450 m across and the ground itself: not the far-cull's to judge.
  group.userData.selfCulled = true;

  // Ice: the kit's paint with a little more sheen, so the low sun glints off the lanes ahead
  // (the same program). Only a little: the glint knows nothing of the planet's shadow.
  const ice = paintMaterial().clone();
  ice.roughness = 0.62;
  ice.metalness = 0.04;
  const bright = new Builder(around);
  bright.lanes(BANDS.main[0], LANES.main);
  bright.lanes(BANDS.outer[0], LANES.outer);
  bright.rim(BANDS.main[0], RIM_COLOR.main, false);
  bright.rim(BANDS.main[1], RIM_COLOR.main, true);
  bright.rim(BANDS.outer[0], RIM_COLOR.outer, false);
  bright.rim(BANDS.outer[1], RIM_COLOR.outer, true);
  bright.rim(BANDS.inner[0], RIM_COLOR.inner, false);
  bright.rim(BANDS.inner[1], RIM_COLOR.inner, true);
  const brightGeometry = bright.build();
  const brightMesh = new THREE.Mesh(brightGeometry, ice);
  brightMesh.name = 'ring-ice';
  brightMesh.receiveShadow = true;
  brightMesh.matrixAutoUpdate = false;
  group.add(brightMesh);

  // The inner band: the same ice, thinner. Drawn before everything else that is see-through,
  // so the rover's dust and every glow lie over it and not under.
  const dusk = paintMaterial().clone();
  dusk.roughness = 0.62;
  dusk.metalness = 0.04;
  dusk.transparent = true;
  dusk.opacity = 0.62;
  const dim = new Builder(around);
  dim.lanes(BANDS.inner[0], LANES.inner);
  const dimGeometry = dim.build();
  const dimMesh = new THREE.Mesh(dimGeometry, dusk);
  dimMesh.name = 'ring-dusk';
  dimMesh.receiveShadow = true;
  dimMesh.renderOrder = -10;
  dimMesh.matrixAutoUpdate = false;
  group.add(dimMesh);

  ctx.scene.add(group);

  // The terrain's own slabs give way to this; their colliders and lookups stay.
  const ground = ctx.terrain.of('saturn').object;
  const hidden: THREE.Object3D[] = [];
  for (const name of ['inner-band', 'main-band', 'outer-band']) {
    const slab = ground?.getObjectByName(name);
    if (slab) {
      slab.visible = false;
      hidden.push(slab);
    }
  }

  return {
    object: group,
    dispose() {
      for (const slab of hidden) slab.visible = true;
      group.removeFromParent();
      brightGeometry.dispose();
      dimGeometry.dispose();
      ice.dispose();
      dusk.dispose();
    },
  };
}

/**
 * A mouth of the wormhole: one ball of glass, hanging off the edge of its world's deck, with
 * the far world's sky inside it.
 *
 * WHAT IT IS. One sphere and one material of the wormhole's program in its first mode
 * (shader.ts says what a pixel of it shows). Opaque and written to the depth buffer, so
 * whatever is nearer hides it and it hides whatever is behind it: a rover that drives in is
 * seen to go into it. The mesh carries no collider: open, the pull takes a rover long before
 * it could touch; shut, the end stands a ball of this size in the physics
 * (src/world/wormhole.ts), so dark glass stops a rover.
 *
 * WHERE THE PICTURE IS AIMED. Whoever looks along the bearing from the lip (level, outward)
 * sees the far body in the middle of the glass; from anywhere else the far sky has turned
 * with the line of sight, as it would in a real ball of glass.
 *
 * RULES. Built with its world and drawn from its first frame, so the world's load links the
 * program and the throat's shell, which shares it, links nothing in the middle of a passage.
 * `userData.selfCulled`: it is this world's one landmark off the deck, never the far-cull's to
 * hide. Nothing is stepped: two numbers are written to a uniform when they change.
 *
 * DEBUG: the mesh is named 'wormhole-mouth'; `open` and `flood` read back what was last set.
 */
import * as THREE from 'three';
import { DEG, MOUTH, type Layout } from './plan';
import { frameTowards, furnishUniforms, makeWormholeMaterial, makeWormholeUniforms } from './shader';

export interface Mouth {
  readonly mesh: THREE.Mesh;
  /** How open it is, 0 (dark glass with a dim seam) … 1, and how flooded with the seam's light, 0 … 1, as last set. */
  readonly open: number;
  readonly flood: number;
  set(open: number, flood: number): void;
  dispose(): void;
}

/** `tier`: 0 high, 1 medium, 2 low. */
export function makeMouth(layout: Layout, tier: 0 | 1 | 2): Mouth {
  const at = layout.mouth;
  const [around, rows] = MOUTH.segments[tier];
  const geometry = new THREE.SphereGeometry(at.radius, around, rows);

  const uniforms = makeWormholeUniforms();
  furnishUniforms(uniforms, layout.world, layout.there, MOUTH.stars[tier]);
  uniforms.uMode.value = 0;
  uniforms.uCenter.value.set(at.x, at.y, at.z);
  uniforms.uRadius.value = at.radius;
  // The far body in the middle for whoever looks along the bearing, level.
  frameTowards(uniforms.uTurn.value, layout.along[0], 0, layout.along[1]);
  uniforms.uSize.value.x = Math.sin((layout.there.sky.space.family === 'hole' ? MOUTH.body.hole : MOUTH.body.gas) * DEG);

  const material = makeWormholeMaterial(uniforms);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'wormhole-mouth';
  mesh.position.set(at.x, at.y, at.z);
  mesh.userData.selfCulled = true;

  return {
    mesh,
    get open() {
      return uniforms.uOpen.value;
    },
    get flood() {
      return uniforms.uFlood.value;
    },
    set(open, flood) {
      uniforms.uOpen.value = open;
      uniforms.uFlood.value = flood;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

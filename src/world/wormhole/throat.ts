/**
 * The throat of the wormhole: what is round the rover between the two mouths. One shell, a
 * ball round the hang point with the rover and the lens inside it, drawn by the wormhole's
 * program in its second mode (shader.ts says what a pixel of it shows).
 *
 * WHERE. In the cell of the world the rover is LEAVING, far off its decks
 * (`WormholeEnd.throat`): the far world is being built meanwhile, and the rover changes world
 * only at the hand-over. The shell is opaque and written to the depth buffer, so it hides the
 * world it hangs by, its sky included; the rover inside it is nearer and is drawn as it is.
 *
 * WHO MOVES IT. Nothing here keeps a clock. src/world/wormhole.ts plays the passage and hands
 * this one `ThroatFrame` a frame, written in place; `frame` turns it into uniforms. Everything
 * in it goes by the passage's clock, never by frames: a long frame while the far world builds
 * is a dropped frame, not a slower passage.
 *
 * RULES. One draw call, and no program of its own: the same source and the same material
 * options as the mouth, which has been drawn since its world's first frame, so the shell's
 * first draw links nothing. Built with its world (one small sphere), hidden until a rover is
 * put into it, and hidden again by every way out. Drawn after the rest of the opaque things
 * (`renderOrder`), so the pixels the rover covers are not shaded twice. `frame` allocates
 * nothing.
 *
 * DEBUG: the mesh is named 'wormhole-throat'; `shown` says whether it is in the picture.
 */
import * as THREE from 'three';
import { DEG, MOUTH, PASS, clamp01, type Layout } from './plan';
import { frameTowards, furnishUniforms, makeWormholeMaterial, makeWormholeUniforms, reachOf, standBody } from './shader';

/** One frame of the throat's picture. Angles in degrees. */
export interface ThroatFrame {
  /** Seconds of the passage's clock: the starlight has streamed, and the bend has turned, for that long. */
  clock: number;
  /** How bright the flow is, 0 … 1. */
  flow: number;
  /** 1: the tube's middle is bent aside. 0: it is straight (reduced motion). */
  bend: number;
  /** The far end's radius. Past 180 it is all round. */
  ahead: number;
  /** The far body's radius in it: a hole's shadow, a giant's globe. */
  body: number;
  /** 0: the far body as it is seen from space … 1: as it is seen from its own deck. */
  arrive: number;
  /** The world left behind: how large it hangs astern, its rings or its disc included, and how much of it shows, 0 … 1. */
  astern: number;
  asternShow: number;
  /** The white the rover came in by, 0 … 1, and the brightness of it all, 0 … 1. */
  glare: number;
  show: number;
  /** The far deck: how much of it shows, 0 … 1, and its height in the scene. */
  deck: number;
  deckY: number;
  /** How far the tube's tint has gone from the near sky's to the far one's, 0 … 1. */
  tint: number;
}

export interface Throat {
  readonly mesh: THREE.Mesh;
  /** It is in the picture. */
  readonly shown: boolean;
  show(): void;
  hide(): void;
  /** Draw this from now on. */
  frame(state: Readonly<ThroatFrame>): void;
  dispose(): void;
}

/** A body's radius is never reckoned as less or more than this, degrees: its sine stays a number a division can take. */
const LEAST = 0.02;
const MOST = 89;

/** `tier`: 0 high, 1 medium, 2 low. */
export function makeThroat(layout: Layout, tier: 0 | 1 | 2): Throat {
  const { end, hang } = layout;
  // Its facets are never seen: every pixel is reckoned from the eye's own ray.
  const geometry = new THREE.SphereGeometry(end.throat.shell, tier === 0 ? 32 : 24, tier === 0 ? 16 : 12);

  const near = layout.world.sky.space;
  const far = layout.there.sky.space;
  const uniforms = makeWormholeUniforms();
  furnishUniforms(uniforms, layout.world, layout.there, MOUTH.stars[tier]);
  uniforms.uMode.value = 1;
  uniforms.uCenter.value.set(hang.x, hang.y, hang.z);
  uniforms.uRadius.value = end.throat.reach;
  // The far end lies the way the rover hangs.
  frameTowards(uniforms.uTurn.value, -Math.sin(hang.heading), 0, -Math.cos(hang.heading));
  // The deck that comes up at the end is the far lip's: its paint, its own colour for the lights, its width.
  const lip = (layout.farEnd ?? end).lip;
  uniforms.uDeckPaint.value.set(lip.paint);
  uniforms.uDeckLight.value.set(lip.color).multiplyScalar(1.7);
  uniforms.uDeck.value.w = lip.radius;
  const nearReach = reachOf(near);

  const material = makeWormholeMaterial(uniforms);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'wormhole-throat';
  mesh.position.set(hang.x, hang.y, hang.z);
  mesh.visible = false;
  // Shown and hidden as a whole by the passage, and the lens is always inside it: neither the far-cull's nor the frustum's to judge.
  mesh.userData.selfCulled = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  return {
    mesh,
    get shown() {
      return mesh.visible;
    },
    show() {
      mesh.visible = true;
    },
    hide() {
      mesh.visible = false;
    },
    frame(state) {
      uniforms.uFlow.value.set(state.clock * PASS.flow, clamp01(state.flow), PASS.bend * state.bend, state.clock * PASS.bendTurn);
      uniforms.uEnds.value.set(Math.max(0, state.ahead) * DEG, clamp01(state.asternShow), clamp01(state.glare), clamp01(state.show));
      uniforms.uSize.value.set(
        Math.sin(Math.min(MOST, Math.max(LEAST, state.body)) * DEG),
        Math.sin(Math.min(MOST, Math.max(LEAST, state.astern / nearReach)) * DEG),
      );
      standBody(uniforms, far, clamp01(state.arrive));
      const deck = uniforms.uDeck.value;
      deck.x = clamp01(state.deck);
      deck.y = state.deckY;
      deck.z = clamp01(state.tint);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

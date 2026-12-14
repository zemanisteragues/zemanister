/**
 * The posts just inside the edges of the openings in the boards: a stout bollard with a band in
 * the stadium's green and a lit cap. They are the first thing a rover meets on its way onto the
 * pitch, so they are street furniture and not part of the boards: each is a small prop of its
 * own (all six are drawn together as one row, see `PropSet.row`), and one that is rammed at
 * speed snaps off its foot, falls with its lamp out and is put back later. Each stands clear
 * of the board that ends beside it (`POST_INSET` in pitch.ts), so the rover that snaps it has
 * a way through.
 *
 * Nothing about the game hangs on them: the boards end where they always did, and the ball is
 * turned back in the openings by the light gates, post or no post.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { Sculpt, asProp, breakable, lit, painted } from '../../props';

/** Height of the post's cap, and the top of the foot that stays behind when it breaks. */
export const GATE_POST = { top: 1.78, foot: 0.2, half: 0.24 } as const;

const LAMP_GLOW = 1.9;
/** What the cap lamp is left with when its post lies broken: the same green, all but out. */
const LAMP_OUT = 0.1;

export interface GatePosts {
  /** A new post, standing on its own origin. Every call returns the same prop. */
  make(): THREE.Group;
  dispose(): void;
}

export function makeGatePosts(): GatePosts {
  const upperParts = (s: Sculpt, from: number): Sculpt => {
    s.box(0.42, 1.7 - from, 0.42, PALETTE.hull, { p: [0, (1.7 + from) / 2, 0] });
    s.box(0.46, 0.16, 0.46, PALETTE.turf, { p: [0, 1.3, 0] });
    s.box(0.5, 0.08, 0.5, PALETTE.trim, { p: [0, 1.74, 0] });
    return s;
  };
  const whole = upperParts(new Sculpt().box(0.6, GATE_POST.foot, 0.6, PALETTE.trim, { p: [0, GATE_POST.foot / 2, 0] }), GATE_POST.foot).build();
  // Broken: the foot keeps a stub of the post with a torn edge, and the post has lost that much.
  const stub = new Sculpt()
    .box(0.6, GATE_POST.foot, 0.6, PALETTE.trim, { p: [0, GATE_POST.foot / 2, 0] })
    .box(0.42, 0.12, 0.42, PALETTE.hull, { p: [0, GATE_POST.foot + 0.06, 0] })
    .box(0.3, 0.07, 0.24, PALETTE.trim, { p: [0.03, GATE_POST.foot + 0.14, -0.04], r: [0.25, 0.4, 0.2] })
    .build();
  const upper = upperParts(new Sculpt().box(0.3, 0.07, 0.3, PALETTE.trim, { p: [0, GATE_POST.foot + 0.17, 0] }), GATE_POST.foot + 0.2).build();
  const lamp = new Sculpt().box(0.3, 0.16, 0.3, '#ffffff', { p: [0, 1.86, 0] }).build();

  return {
    make() {
      const group = new THREE.Group();
      group.name = 'gate-post';
      const body = painted(whole);
      const lantern = lit(lamp, PALETTE.turf, LAMP_GLOW);
      group.add(body, lantern);
      let stump: THREE.Mesh | null = null;
      asProp(group, 'gate-post', [{ shape: 'box', half: [GATE_POST.half, 0.9, GATE_POST.half], at: [0, 0.9, 0] }]);
      return breakable(group, {
        kind: 'post',
        lit: true,
        // Stouter than a lamp post: it takes a real run-up, and costs the rover more of its speed.
        speed: 6,
        carry: 0.8,
        mass: 20,
        // The post above its foot, and the cap, which keeps the fallen end off the ground.
        shapes: [
          { shape: 'box', half: [0.2, 0.62, 0.2], at: [0, 1.05, 0] },
          { shape: 'box', half: [0.25, 0.09, 0.25], at: [0, 1.8, 0] },
        ],
        onBreak() {
          body.geometry = upper;
          // The shared glow materials are never touched: the lamp is handed a dark one.
          lantern.material = glow(PALETTE.turf, LAMP_OUT);
          stump ??= painted(stub);
          return stump;
        },
        onRestore() {
          body.geometry = whole;
          lantern.material = glow(PALETTE.turf, LAMP_GLOW);
        },
      });
    },
    dispose() {
      whole.dispose();
      stub.dispose();
      upper.dispose();
      lamp.dispose();
    },
  };
}

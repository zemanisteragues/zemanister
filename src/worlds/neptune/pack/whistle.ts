/**
 * The Whistle: the 30 m mast at the pier's upwind end, with its spinning cups, its three
 * pipes and the round shield that keeps its foot calm. It is what the pier points at from
 * the pad, so it is installed with the world and never sleeps: two painted meshes (the mast
 * and the rotor) and one lamp.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { Sculpt, lit, painted } from '../../../world/props';
import type { GameContext, System } from '../../../types';
import { GALE, HEAD, WHISTLE } from '../course';
import { gustAt, type GustClock } from './air';
import { arcPanels, panelCollider, sculptPanel } from './panels';
import { TONE } from './tones';

export function createWhistle(ctx: GameContext, clock: GustClock): System {
  const H = WHISTLE.height;
  const group = new THREE.Group();
  group.name = 'neptune-whistle';
  // Seen from the pad, 290 m off: not the far-cull's to hide.
  group.userData.selfCulled = true;
  ctx.scene.add(group);

  const s = new Sculpt();
  const l = new Sculpt();
  s.push({ p: [WHISTLE.x, 0, WHISTLE.z] });
  // The foot: a drum with a collar.
  s.cyl(1.5, 1.75, 0.9, 8, TONE.navy, { p: [0, 0.48, 0] });
  s.cyl(1.2, 1.5, 0.35, 8, TONE.steel, { p: [0, 1.1, 0] });
  // The shaft, in bands that grow shorter towards the top.
  const top = H - 3.2;
  let y = 1.25;
  for (let i = 0; y < top; i++) {
    const next = Math.min(top, y + 4.2 - i * 0.25);
    const r0 = 0.62 - (0.4 * (y - 1.25)) / (top - 1.25);
    const r1 = 0.62 - (0.4 * (next - 1.25)) / (top - 1.25);
    s.cyl(r1, r0, next - y, 6, i % 2 === 0 ? TONE.ice : TONE.blue, { p: [0, (y + next) / 2, 0] });
    y = next;
  }
  // Two galleries.
  for (const at of [9.5, 19]) {
    s.cyl(1.25, 1.25, 0.12, 8, TONE.navy, { p: [0, at, 0] });
    s.torus(1.25, 0.05, 4, 8, TONE.steel, { p: [0, at + 0.9, 0], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * Math.PI * 2;
      s.box(0.06, 0.9, 0.06, TONE.steel, { p: [Math.cos(a) * 1.25, at + 0.45, Math.sin(a) * 1.25] });
    }
  }
  // The pipes: three of different lengths on the downwind side, each with its slot.
  for (const [k, length] of [[-1, 4.4], [0, 5.6], [1, 3.4]] as const) {
    const px = k * 0.62;
    const base = top - 4.6;
    s.cyl(0.24, 0.2, length, 6, TONE.ice, { p: [px, base + length / 2, 0.62] });
    s.cyl(0.27, 0.27, 0.16, 6, TONE.navy, { p: [px, base + length, 0.62] });
    s.box(0.26, 0.5, 0.1, TONE.navy, { p: [px, base + 0.9, 0.84] });
    s.box(0.36, 0.1, 0.5, TONE.steel, { p: [px, base + 0.1, 0.4] });
  }
  // The head the rotor turns on, and the lamp.
  s.cyl(0.3, 0.22, 2.4, 6, TONE.navy, { p: [0, top + 1.2, 0] });
  s.cyl(0.42, 0.42, 0.3, 8, TONE.steel, { p: [0, top + 2.2, 0] });
  l.cyl(0.16, 0.2, 0.5, 6, TONE.white, { p: [0, H - 0.25, 0] });
  s.pop();

  // The shield, upwind of the foot.
  const sweep = WHISTLE.shield.sweep;
  const shield = arcPanels(HEAD.x, HEAD.z, WHISTLE.shield.radius, -sweep, sweep, WHISTLE.shield.height, 3.4, TONE.flag);
  for (const spot of shield) sculptPanel(s, spot);

  const colliders: RAPIER.Collider[] = shield.map((spot) => panelCollider(ctx, spot));
  colliders.push(
    ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(0.6, 1.7), { position: { x: WHISTLE.x, y: 0.63, z: WHISTLE.z } }),
    ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(H / 2 - 1, 0.65), { position: { x: WHISTLE.x, y: H / 2 + 0.3, z: WHISTLE.z } }),
  );

  const body = s.build();
  const lampGeometry = l.build();
  const mast = painted(body);
  // Thin and far: its shadow would be a line across the head for one draw call more.
  mast.castShadow = false;
  const lamp = lit(lampGeometry, TONE.signal, 1.8);
  group.add(mast, lamp);

  // The rotor: three arms with a cup each, open to the same side so the wind turns it.
  const r = new Sculpt();
  r.cyl(0.34, 0.34, 0.24, 8, TONE.navy);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    r.push({ r: [0, a, 0] });
    r.box(2.3, 0.1, 0.12, TONE.steel, { p: [1.2, 0, 0] });
    // A half shell lying on its side, and its dark inside.
    const cup = { p: [2.4, 0, 0], r: [Math.PI / 2, 0, 0] } as const;
    r.ball(0.62, 8, 4, TONE.flag, cup, 0, Math.PI / 2);
    r.add(new THREE.SphereGeometry(0.6, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), TONE.navy, cup, true);
    r.pop();
  }
  const rotorGeometry = r.build();
  const rotor = painted(rotorGeometry);
  rotor.castShadow = false;
  rotor.position.set(WHISTLE.x, top + 2.5, WHISTLE.z);
  group.add(rotor);

  const still = ctx.reducedMotion;
  let spin = 0;

  return {
    update(dt) {
      // It turns with the gale and races in a gust; slowly and evenly where motion is to stay calm.
      const rate = still ? 0.7 : 3.2 + 9 * gustAt(clock, WHISTLE.z) * (GALE.gust / 30);
      spin = (spin + rate * dt) % (Math.PI * 2);
      rotor.rotation.y = spin;
    },
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      group.removeFromParent();
      body.dispose();
      lampGeometry.dispose();
      rotorGeometry.dispose();
    },
  };
}

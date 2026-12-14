/**
 * The lighthouse hill, and the field walls.
 *
 *  - THE LIGHTHOUSE stands on the hill's top and is seen from the whole island and from the
 *    sea, so it belongs to the world: it is installed with it, not with a place. Striped,
 *    with a gallery and a lantern whose two beams turn slowly.
 *  - THE LOOKOUT is the place at its foot, on the east rim of the top: a plaque that says what
 *    this island is, a bell to ring, a telescope and a bench. Not on the way to anything.
 *  - THE WALLS are lengths of dry stone along the lanes. They tumble when rammed hard and are
 *    stood up again when nobody is looking.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { AudioSystem, GameContext, Interactable, System, WorldHost } from '../../../types';
import { holo } from '../../../world/materials';
import { Sculpt, createPropSet, headingTo, lit, makeTelescope, painted } from '../../../world/props';
import { makeTextPanel } from '../../../world/text';
import { HILL, LIGHTHOUSE, LOOKOUT, WALLS } from './layout';
import { RED, STONE, WALL_PIECE, WARM, WHITE, WOOD_DARK, createShapes, makeBench, makeWallPiece } from './things';

const TOWER = 13;
/** Radians a second the lantern turns; slower where motion is to stay calm. */
const TURN = 0.42;

/** The lighthouse: with the world, so that it is there from the first frame wherever the rover arrives. */
export function createLighthouse(ctx: GameContext): System {
  const { x, z } = LIGHTHOUSE;
  const ground = ctx.terrain.heightAt(x, z);
  const root = new THREE.Group();
  root.name = 'earth-lighthouse';
  root.position.set(x, ground, z);
  // Its door looks down the ramp, where visitors come up.
  root.rotation.y = Math.PI;
  // Tall and seen from afar: not the far-cull's to hide.
  root.userData.selfCulled = true;
  ctx.scene.add(root);

  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(2.75, 2.95, 0.7, 10, STONE[1], { p: [0, 0.35, 0] });
  // Five bands, red and white by turns, tapering.
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const r0 = 2.35 - (0.85 * i) / bands;
    const r1 = 2.35 - (0.85 * (i + 1)) / bands;
    const h = TOWER / bands;
    s.cyl(r1, r0, h, 10, i % 2 === 0 ? WHITE : RED, { p: [0, 0.7 + h * (i + 0.5), 0] });
  }
  const top = 0.7 + TOWER;
  // The door and three small windows up the front.
  s.box(1.0, 1.9, 0.3, WOOD_DARK, { p: [0, 1.65, -2.3] });
  s.box(1.3, 0.16, 0.4, STONE[2], { p: [0, 2.7, -2.3] });
  for (let i = 1; i < 4; i++) s.box(0.5, 0.7, 0.2, '#2a3a4a', { p: [0, 0.7 + (TOWER / 4) * i + 0.6, -(2.35 - (0.85 * i) / 4) + 0.02] });
  // The gallery and its rail.
  s.cyl(2.2, 1.9, 0.22, 10, STONE[1], { p: [0, top + 0.11, 0] });
  s.torus(2.05, 0.05, 4, 10, '#2a2742', { p: [0, top + 1.05, 0], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    s.box(0.06, 0.9, 0.06, '#2a2742', { p: [Math.sin(a) * 2.05, top + 0.62, Math.cos(a) * 2.05] });
  }
  // The lantern room: a glass drum between mullions, under a red cap.
  l.cyl(1.05, 1.05, 1.7, 8, '#ffffff', { p: [0, top + 1.07, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    s.box(0.1, 1.8, 0.1, '#2a2742', { p: [Math.sin(a) * 1.1, top + 1.1, Math.cos(a) * 1.1] });
  }
  s.cyl(1.25, 1.25, 0.14, 8, '#2a2742', { p: [0, top + 0.27, 0] });
  s.cyl(0.25, 1.45, 1.0, 8, RED, { p: [0, top + 2.5, 0] });
  s.ball(0.2, 6, 4, '#2a2742', { p: [0, top + 3.1, 0] });
  const body = s.build();
  const glass = l.build();
  root.add(painted(body), lit(glass, WARM, 1.25));

  // The beams: two faint cones from the lantern, turning. Additive, so daylight leaves only a shimmer of them.
  const cone = new THREE.CylinderGeometry(0.2, 1.5, 20, 6, 1, true);
  cone.rotateX(Math.PI / 2);
  cone.translate(0, 0, -11);
  const beams = new Sculpt();
  beams.add(cone.clone(), '#ffffff');
  beams.add(cone, '#ffffff', { r: [0, Math.PI, 0] });
  const beamShape = beams.build();
  const lamp = new THREE.Mesh(beamShape, holo('#fff0c0', 0.035));
  lamp.position.y = top + 1.1;
  root.add(lamp);

  const collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder((TOWER + 0.7) / 2, 2.5), { position: { x, y: ground + (TOWER + 0.7) / 2, z } });
  const rate = ctx.reducedMotion ? TURN * 0.25 : TURN;

  return {
    update(dt) {
      lamp.rotation.y += rate * dt;
    },
    dispose() {
      ctx.physics.removeStatic(collider);
      root.removeFromParent();
      body.dispose();
      glass.dispose();
      beamShape.dispose();
    },
  };
}

/** The lookout on the hill's top. Declared as a site: built when the rover comes near, in slices. */
export function declareLookout(host: WorldHost): void {
  host.site({ id: 'earth:lookout', center: [HILL.x, HILL.z], radius: HILL.top + 2, label: 'Polishing the plaque' }, async (site) => {
    const card = { kicker: 'Home Shore · Lookout', title: 'Earth', body: 'This is where everyone is from.', accent: WORLDS.earth.words.accent };
    const stone = await site.install('earth:lookout', 'Setting the stone', (ctx): System & { plinth: THREE.Group } => {
      const props = createPropSet(ctx, 'earth-lookout');
      const out = headingTo(HILL.x, HILL.z, LOOKOUT.x, LOOKOUT.z);
      const ground = ctx.terrain.heightAt(LOOKOUT.x, LOOKOUT.z);

      // The plaque's stone: a block with a leaning slab, read with the sea behind it.
      const s = new Sculpt();
      s.box(2.6, 0.9, 0.8, STONE[0], { p: [0, 0.45, 0] });
      s.box(2.8, 0.16, 1.0, STONE[1], { p: [0, 0.08, 0] });
      s.box(2.5, 1.5, 0.12, STONE[3], { p: [0, 1.52, 0.2], r: [0.3, 0, 0] });
      const block = s.build();
      const plinth = new THREE.Group();
      plinth.add(painted(block));
      plinth.position.set(LOOKOUT.x, ground, LOOKOUT.z);
      // Its face towards whoever comes from the middle of the top.
      plinth.rotation.y = out + Math.PI;
      props.group.add(plinth);
      const block2 = ctx.physics.addStaticBox({ x: LOOKOUT.x, y: ground + 0.6, z: LOOKOUT.z }, { x: 1.35, y: 0.6, z: 0.5 }, out + Math.PI);

      // The bell on its post beside the plaque.
      const bx = LOOKOUT.x - Math.cos(out) * 2.6;
      const bz = LOOKOUT.z + Math.sin(out) * 2.6;
      const b = new Sculpt();
      b.box(0.16, 2.3, 0.16, WOOD_DARK, { p: [0, 1.15, 0] });
      b.box(0.9, 0.12, 0.12, WOOD_DARK, { p: [0.36, 2.2, 0] });
      b.cyl(0.1, 0.26, 0.34, 8, '#d8a23c', { p: [0.66, 1.9, 0] });
      b.box(0.03, 0.2, 0.03, '#3a3632', { p: [0.66, 1.66, 0] });
      const bellShape = b.build();
      const bell = painted(bellShape);
      bell.position.set(bx, ctx.terrain.heightAt(bx, bz), bz);
      bell.rotation.y = out;
      props.group.add(bell);
      const post = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(1.15, 0.12), { position: { x: bx, y: bell.position.y + 1.15, z: bz } });

      // Ringing it plays a short figure up the scale. Nothing else: the plaque is the point.
      let swing = 0;
      const item: Interactable = {
        id: 'earth-lookout-plaque',
        position: new THREE.Vector3(LOOKOUT.x + Math.sin(out) * 2.2, ground, LOOKOUT.z + Math.cos(out) * 2.2),
        radius: 3.6,
        prompt: 'Ring the bell',
        card,
        onActivate() {
          const audio = ctx.audio as AudioSystem | undefined;
          [13, 15, 18].forEach((degree, i) => audio?.tone(degree, { voice: 'chime', volume: 0.7, delay: i * 0.22 }));
          swing = 1;
        },
      };
      ctx.interactions.add(item);

      return {
        plinth,
        update(dt, elapsed) {
          props.update(dt, elapsed);
          if (swing > 0) {
            swing = Math.max(0, swing - dt * 0.6);
            bell.rotation.z = ctx.reducedMotion ? 0 : Math.sin(elapsed * 9) * 0.12 * swing;
          }
        },
        dispose() {
          ctx.interactions.remove(item.id);
          ctx.physics.removeStatic(block2);
          ctx.physics.removeStatic(post);
          props.dispose();
          block.dispose();
          bellShape.dispose();
        },
      };
    });
    // The plate on the stone: its words are drawn to a texture, a piece of work of its own.
    if (stone) {
      await site.install('earth:lookout-plate', 'Polishing the plaque', (): System => {
        const plate = makeTextPanel(card, { width: 2.2, height: 1.24, theme: 'light', accent: card.accent });
        plate.object.position.set(0, 1.52, 0.125);
        plate.object.rotation.set(0.3, 0, 0);
        stone.plinth.add(plate.object);
        return {
          dispose() {
            plate.object.removeFromParent();
            plate.dispose();
          },
        };
      });
    }
    // Somewhere to sit, and something to look through.
    await site.install('earth:lookout-seat', 'Setting out the bench', (ctx): System => {
      const shapes = createShapes();
      const props = createPropSet(ctx, 'earth-lookout-seat');
      const out = headingTo(HILL.x, HILL.z, LOOKOUT.x, LOOKOUT.z);
      props.place(makeBench(shapes), { x: LOOKOUT.x + Math.sin(out) * 0.2 + Math.cos(out) * 3.6, z: LOOKOUT.z + Math.cos(out) * 0.2 - Math.sin(out) * 3.6, heading: out });
      return {
        update: (dt, elapsed) => props.update(dt, elapsed),
        dispose() {
          props.dispose();
          shapes.dispose();
        },
      };
    });
    await site.install('earth:lookout-glass', 'Focusing the telescope', (ctx): System => {
      const props = createPropSet(ctx, 'earth-lookout-glass');
      const out = headingTo(HILL.x, HILL.z, LOOKOUT.x, LOOKOUT.z);
      props.place(makeTelescope({ length: 2.6, aperture: 0.7, color: WORLDS.earth.words.accent }), { x: HILL.x + 2.5, z: HILL.z + 6.5, heading: out + 0.5 });
      return {
        update: (dt, elapsed) => props.update(dt, elapsed),
        dispose: () => props.dispose(),
      };
    });
  });
}

/** The field walls: every length of them one instanced batch, each length breaking by itself. */
export function declareWalls(host: WorldHost): void {
  // The middle of the island and a radius that takes in all three runs.
  host.site({ id: 'earth:walls', center: WORLDS.earth.center, radius: 90, label: 'Stacking the field walls' }, async (site) => {
    await site.install('earth:walls', 'Stacking the field walls', (ctx): System => {
      const shapes = createShapes();
      const props = createPropSet(ctx, 'earth-walls');
      const spots: { x: number; z: number; heading: number }[] = [];
      for (const line of WALLS) {
        for (let i = 0; i + 1 < line.length; i++) {
          const [ax, az] = line[i];
          const [bx, bz] = line[i + 1];
          const length = Math.hypot(bx - ax, bz - az);
          const pieces = Math.max(1, Math.floor(length / (WALL_PIECE.length + 0.02)));
          // A piece runs along its own X: turned so that X lies along the line.
          const heading = Math.atan2(-(bz - az), bx - ax);
          for (let k = 0; k < pieces; k++) {
            // A gap here and there, where a wall has long since fallen in.
            if ((k * 7 + i * 3) % 9 === 4) continue;
            const t = (k + 0.5) / pieces;
            spots.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, heading });
          }
        }
      }
      props.row(() => makeWallPiece(shapes), spots);
      return {
        update: (dt, elapsed) => props.update(dt, elapsed),
        dispose() {
          props.dispose();
          shapes.dispose();
        },
      };
    });
  });
}

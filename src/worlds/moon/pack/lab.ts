/**
 * The ORBIT reward, a driveable prototype bay above the Moon. Neither the deck nor
 * its controls exist on the ground. The pad row uses the deck's absolute height.
 * Any reset, quick trip or departure takes the whole room and its gravity test away.
 */
import * as THREE from 'three';
import type { GameContext, Interactable } from '../../../types';
import {
  KIT_COLORS as C,
  Sculpt,
  asProp,
  createPropSet,
  lit,
  makeBeaconPadRow,
  painted,
  type ColliderSpec,
} from '../../../world/props';
import { makeLabel } from '../../../world/text';

const X = -193,
  Y = 45,
  Z = -55;
// Keep the lens comfortably inside the bay. A drag or zoom still takes precedence.
const VIEW = { pitch: 0.31, distance: 9.6, fov: 60, lift: 4 };
const STATIONS = [
  {
    id: 'gravity',
    x: -10,
    z: -7,
    title: 'Gravity bench',
    prompt: 'Toggle lift',
    body: 'Hop to test the flight time. An upward force cancels half the pull on the chassis while the wheels are off the floor.',
  },
  {
    id: 'model',
    x: 0,
    z: -7,
    title: 'Rover prototype',
    prompt: 'Toggle assembly',
    body: 'Pull the wheels apart to see the axles, then bring the test rig back together.',
  },
  {
    id: 'chime',
    x: 10,
    z: -7,
    title: 'Sound bench',
    prompt: 'Play the scale',
    body: 'Five steps to the next octave. The score, the arrival chimes and this bench use the same pentatonic scale.',
  },
  {
    id: 'return',
    x: 0,
    z: 12,
    title: 'Return lift',
    prompt: 'Return to the Moon',
    body: 'Take the lift to the landing pad. Your recovered letters stay in the Tools menu.',
  },
] as const;

export function createMoonLab(ctx: GameContext) {
  const pads = STATIONS.map((s) => new THREE.Vector3(X + s.x, Y, Z + s.z));
  const debug = { active: false, gravity: false, exploded: false, chimes: 0, pads };
  let room: ReturnType<typeof build> | undefined;
  function leave() {
    if (!room) return;
    ctx.cameraRig.setRest(null);
    room.dispose();
    room = undefined;
    debug.active = debug.gravity = debug.exploded = false;
  }
  function enter() {
    if (ctx.worlds.current.id !== 'moon' || ctx.flight?.busy || ctx.activities.current || ctx.state.cinematic) return;
    leave();
    room = build();
    debug.active = true;
    ctx.rover.teleport(X, Z + 4.6, 0, Y);
    ctx.cameraRig.setRest(VIEW);
    ctx.events.emit('ui:notice', { text: 'ORBIT · Three benches ahead. Lift behind you.' });
  }
  function checkPosition() {
    if (!room) return;
    const p = ctx.rover.position;
    if (ctx.worlds.current.id !== 'moon' || p.y < Y - 1 || Math.abs(p.x - X) > 19 || Math.abs(p.z - Z) > 17) leave();
  }
  function build() {
    const props = createPropSet(ctx, 'moon:prototype-bay');
    const wall = new Sculpt(),
      lights = new Sculpt();
    const colliders: ColliderSpec[] = [];
    function solid(x: number, y: number, z: number, w: number, h: number, d: number, color: string) {
      wall.box(w, h, d, color, { p: [x, y, z] });
      colliders.push({ shape: 'box', half: [w / 2, h / 2, d / 2], at: [x, y, z] });
    }
    solid(0, -0.45, 0, 36, 0.9, 32, C.trimLight);
    // Inlaid deck tiles, guide rails and the orange lane to the return lift.
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j < 4; j++) {
        wall.box(3.94, 0.018, 3.94, C.trim, { p: [4 * i, 0, 4 * j + 2] });
        for (const x of [-1.7, 1.7]) wall.box(0.12, 0.015, 0.12, C.trimLight, { p: [4 * i + x, 0.01, 4 * j + 0.3] });
      }
    for (const s of [-1, 1]) {
      solid(s * 17.8, 3.6, 0, 0.4, 7.2, 32, C.trim);
      solid(0, 3.6, s * 15.8, 35.2, 7.2, 0.4, C.trim);
      lights.box(0.08, 0.08, 31, C.hull, { p: [s * 17.55, 1.1, 0] });
      lights.box(35, 0.08, 0.08, C.hull, { p: [0, 1.1, s * 15.55] });
      for (let i = -2; i <= 2; i++) {
        const z = i * 7;
        wall.box(0.38, 7.2, 0.42, C.hull, { p: [s * 17.8, 3.6, z] });
        wall.beam([s * 17.8, 6.8, z], [s * 14, 9.5, z], 0.42, 0.42, C.shade);
        wall.box(0.08, 2.85, Math.abs(i) === 2 ? 3.1 : 5.8, C.glass, { p: [s * 17.58, 3.15, z] });
        lights.box(0.09, 1.4, 0.28, C.hull, { p: [s * 17.5, 4.45, z] });
      }
      for (let i = -3; i <= 3; i++) {
        const x = i * 5;
        wall.box(0.38, 5.3, 0.38, C.shade, { p: [x, 2.65, s * 15.68] });
        wall.box(4.36, 2.85, 0.08, C.glass, { p: [x, 3.15, s * 15.57] });
        wall.box(4.4, 0.3, 0.1, C.orange, { p: [x, 1.6, s * 15.55] });
      }
      wall.box(0.55, 0.6, 32, C.hull, { p: [s * 14, 9.5, 0] });
      wall.box(35, 0.28, 0.14, C.shade, { p: [0, 5.1, s * 15.54] });
      lights.box(35, 0.08, 0.12, C.hull, { p: [0, 5.28, s * 15.54] });
      lights.box(0.16, 0.1, 31, C.hull, { p: [s * 14, 9.18, 0] });
      wall.box(0.16, 0.02, 8, C.orange, { p: [s * 2, 0.025, 10] });
      for (let i = 0; i < 3; i++) wall.beam([s * 0.9, 0.04, 6 + i * 1.15], [0, 0.04, 6.5 + i * 1.15], 0.15, 0.04, C.orange);
    }
    for (const z of [-14, 0, 14]) {
      wall.box(28, 0.5, 0.42, C.shade, { p: [0, 9.5, z] });
      lights.box(16, 0.1, 0.12, C.hull, { p: [0, 9.2, z] });
    }
    const sign = (caption: string, x: number, y: number, z: number, angle: number, height: number) => {
      const tag = props.add(makeLabel(caption, { height, plate: true, color: C.hull }));
      tag.object.position.set(X + x, Y + y, Z + z);
      tag.object.rotation.y = angle;
    };
    sign('O R B I T    /    PROTOTYPE BAY', 0, 6.68, -15.3, Math.PI, 0.84);
    sign('RETURN LIFT', 0, 3.2, 15.4, 0, 0.88);
    for (const [i, bench] of STATIONS.slice(0, 3).entries()) {
      const x = bench.x;
      solid(x, 0.52, -12.7, 6, 1.04, 4, C.shade);
      solid(x, 1.17, -12.7, 6.1, 0.26, 4.1, C.trim);
      lights.box(5.9, 0.11, 0.08, C.hull, { p: [x, 0.9, -10.66] });
      sign('0' + (i + 1) + '   ' + bench.title.toUpperCase(), x, 5.55, -13, Math.PI, 0.54);
      for (const side of [-1, 1]) lights.box(0.07, 0.018, 4, C.hull, { p: [x + side * 2, 0.025, -7] });
    }
    for (let i = 0; i < 3; i++) {
      wall.torus(1.5, 0.07, 6, 32, i === 1 ? C.orange : C.hull, { p: [-10, 3, -12.7], r: [i * 0.74, i * 1.04, 0] });
    }
    lights.ball(0.57, 16, 10, C.hull, { p: [-10, 3, -12.7] });
    wall.cyl(0.29, 0.42, 0.3, 12, C.foil, { p: [-10, 1.45, -12.7] });
    colliders.push({ shape: 'ball', radius: 1.57, at: [-10, 3, -12.7] });
    for (let j = 0; j < 9; j++) {
      const height = 1.2 + Math.sin(j * 0.82) * 0.76 + j * 0.14;
      wall.cyl(0.22, 0.24, height, 12, C.foil, { p: [7.6 + 0.6 * j, 1.3 + height / 2, -12.7] });
      lights.cyl(0.22, 0.22, 0.18, 12, C.hull, { p: [7.6 + 0.6 * j, 1.38 + height, -12.7] });
      colliders.push({
        shape: 'cylinder',
        halfHeight: (height + 0.17) / 2,
        radius: 0.24,
        at: [7.6 + 0.6 * j, 1.385 + height / 2, -12.7],
      });
    }
    solid(0, 1.72, -12.7, 1.2, 0.84, 1.25, C.foil);
    colliders.push(
      { shape: 'box', half: [1.48, 0.62, 1.36], at: [0, 2.27, -12.7] },
      { shape: 'box', half: [0.82, 0.38, 0.81], at: [0, 3.2, -12.7] },
    );
    wall.box(2.8, 0.75, 1.8, C.orange, { p: [0, 2.5, -12.7] });
    wall.box(1.6, 0.76, 1.56, C.hull, { p: [0, 3.2, -12.7] });
    wall.box(1.64, 0.45, 1.61, C.trim, { p: [0, 3.25, -12.7] });
    for (const s of [-1, 1]) {
      wall.box(0.08, 0.46, 1.63, C.hull, { p: [s * 0.69, 3.25, -12.7] });
      wall.box(0.44, 0.12, 1.1, C.glass, { p: [s * 0.33, 3.6, -12.7] });
      lights.box(0.12, 0.17, 0.4, C.hull, { p: [1.42, 2.62, -12.7 + s * 0.55] });
    }
    for (const x of [-0.93, 0.93]) wall.box(0.17, 0.17, 2.5, C.trimLight, { p: [x, 2.22, -12.7] });
    const wheels: THREE.Group[] = [];
    const tire = new Sculpt();
    tire.cyl(0.58, 0.58, 0.4, 16, C.trim, { r: [Math.PI / 2, 0, 0] });
    tire.cyl(0.3, 0.3, 0.44, 12, C.foil, { r: [Math.PI / 2, 0, 0] });
    tire.cyl(0.13, 0.13, 0.48, 8, C.trimLight, { r: [Math.PI / 2, 0, 0] });
    const tireGeo = tire.build();
    for (const side of [-1, 1]) {
      const pair = new THREE.Group();
      for (const x of [-0.93, 0.93]) {
        const mesh = painted(tireGeo);
        mesh.position.x = x;
        pair.add(mesh);
      }
      pair.position.set(0, 2.22, -12.7 + side * 1.12);
      wheels.push(pair);
    }
    const deck = wall.build(),
      strips = lights.build();
    const shell = new THREE.Group();
    shell.add(painted(deck), lit(strips, C.teal), ...wheels);
    props.place(
      asProp(shell, 'prototype-bay', colliders, { owned: [deck, strips, tireGeo] }),
      { x: X, z: Z, y: Y - ctx.terrain.heightAt(X, Z) },
      { breakable: false },
    );
    const row = props.add(makeBeaconPadRow(pads, { radius: 1.65, color: C.teal }));
    const push = ctx.rover.addPush({
      world: 'moon',
      grounded: 0,
      sample(_p, _v, out) {
        if (debug.gravity) out.y = 0.5 * Math.abs(ctx.worlds.current.gravity);
      },
    });
    const stations: Interactable[] = STATIONS.map((s, i) => ({
      id: 'lab:' + s.id,
      position: pads[i],
      radius: 3,
      card: { kicker: 'ORBIT · Developer room', title: s.title, body: s.body, accent: C.teal },
      prompt: s.prompt,
      onFocus() {
        row.setActive(i, true);
      },
      onBlur() {
        row.setActive(i, false);
      },
      onActivate() {
        if (s.id === 'return') {
          ctx.events.emit('ui:travel', { id: 'landing' });
          return;
        }
        let text: string;
        if (s.id === 'gravity') {
          debug.gravity = !debug.gravity;
          text = debug.gravity ? 'Lift on · Hop to feel half gravity.' : 'Normal gravity restored.';
        } else if (s.id === 'model') {
          debug.exploded = !debug.exploded;
          text = debug.exploded ? 'Wheel assemblies separated.' : 'Wheel assemblies reattached.';
        } else {
          debug.chimes++;
          for (let j = 0; j <= 5; j++) ctx.audio.tone(10 + j, { voice: 'pluck', delay: j * 0.14 });
          text = 'D · E · F♯ · A · B · D';
        }
        ctx.events.emit('ui:notice', { text });
      },
    }));
    for (const station of stations) ctx.interactions.add(station);
    let separation = 0;
    return {
      update(dt: number, elapsed: number) {
        // Fan the wheels out and lift the far pair so all four can be seen from the pad.
        const target = debug.exploded ? 1 : 0;
        if (target !== separation) {
          separation = ctx.reducedMotion ? target : THREE.MathUtils.damp(separation, target, 8, dt);
          if (Math.abs(target - separation) < 0.001) separation = target;
          for (let i = 0; i < 2; i++) {
            const pair = wheels[i];
            pair.position.z = -12.7 + (i ? 1 : -1) * (1.12 + separation * 0.58);
            pair.position.y = 2.22 + (i ? 0 : separation * 1.47);
            pair.children[0].position.x = -0.93 - 1.35 * separation;
            pair.children[1].position.x = 0.93 + 1.35 * separation;
          }
        }
        props.update(dt, elapsed);
      },
      dispose() {
        push.remove();
        for (const station of stations) ctx.interactions.remove(station.id);
        props.dispose();
      },
    };
  }
  const off = [
    ctx.events.on('lab:enter', enter),
    ctx.events.on('rover:teleport', checkPosition),
    ctx.events.on('rover:respawn', leave),
    ctx.events.on('world:change', leave),
  ];
  return {
    debug,
    update(dt: number, elapsed: number) {
      if (!room) return;
      checkPosition();
      if (room) ctx.cameraRig.setRest(VIEW);
      room?.update(dt, elapsed);
    },
    dispose() {
      leave();
      off.forEach((fn) => fn());
    },
  };
}

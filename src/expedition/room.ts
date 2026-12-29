/** A pressure suit has six translational jets. Throttle flies down the lane,
 * steering strafes, Hop rises and Brake descends. The player can always back out.
 */
import * as THREE from 'three';
import type { GameContext } from '../types';
import { createPilotModel } from './pilots/models';
import { build, MISSIONS, MODULES, ORE, recover, save, type Ledger, type Mission } from './log';
import { gallery } from './gallery';
import { scenery, berth } from './scenery';
import { kit, BLUE, GOLD, RED, DARK, WHITE, release } from './workshop';
import { air } from './air';
import { makeView } from './view';

const GLYPHS = ['diamond', 'twins', 'crown'];
const ORDER = [1, 2, 0];
const Z = [-5, -21, -37];
const lanes = [-5, 0, 5];
const hue = [BLUE, GOLD, 0xfa7fc7];

function gate(lane: number, id: Mission) {
  const { piece: p, finish } = kit();
  const rune = id === 'ruins',
    core = id === 'wreck' || id === 'cave',
    collapse = id === 'fold';
  const tint = collapse ? GOLD : rune ? hue[lane] : id === 'cave' ? 0xff76ad : BLUE;
  const width = collapse ? 3.65 : 1.95;
  p('band', tint, 0, 0, 0, width, width, 1.4);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    p('plate', i % 3 === 0 ? WHITE : DARK, -width * Math.sin(a), width * Math.cos(a), 0, 0.6, 0.26, 0.49, a);
  }
  if (rune || core || id === 'yard') {
    const n = rune ? lane + 1 : 1;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) * 0.5) * 0.74;
      p('light', tint, x, 0, 0, n === 1 ? 1.2 : 0.58, i === 1 && n === 3 ? 2.36 : 1.86, 1);
    }
    if (id === 'wreck') {
      p('plate', WHITE, 0, 0.99, 0, 1.38, 0.33, 1.1);
      p('plate', WHITE, 0, -0.99, 0, 1.38, 0.33, 1.1);
    }
  }
  return finish('Beacon ' + lane);
}

/** The light membrane contracts behind the player. Touching it pulls the suit back. */
function makeFront() {
  const { piece: p, finish } = kit();
  for (let i = 0; i < 9; i++) p('band', i % 2 ? RED : GOLD, 0, 0, 0, 2 + i * 1.2, 2 + i * 1.2, 4);
  for (let i = 0; i < 50; i++) {
    const a = i * 2.4;
    p('light', RED, Math.sin(a) * 10, Math.cos(a) * 9, 0, 0.46, 3 + Math.sin(a * 5), 0.8, -a);
  }
  const front = finish('Collapse front');
  front.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(13, 48),
      new THREE.MeshBasicMaterial({
        color: 0xfd276a,
        opacity: 0.35,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  return front;
}

export async function makeRoom(ctx: GameContext, id: Mission, log: Ledger, gpu: boolean, award: () => void) {
  const scene = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(66, ctx.camera.aspect, 0.18, 280);
  const world = ctx.worlds.current.id;
  const seed = Object.keys(ORE).indexOf(world) + 21;
  const museum = id === 'gallery' ? gallery(ctx, scene) : null;
  const map = await scenery(scene, museum ? 'yard' : id, seed, ctx.quality.settings.tier !== 'low', ctx.reducedMotion);
  const suit = createPilotModel('suit');
  scene.add(suit.group);
  const pos = new THREE.Vector3(0, 2, 7);
  const velocity = new THREE.Vector3();
  const yard = id === 'yard',
    ruins = id === 'ruins',
    fold = id === 'fold';
  const gates: THREE.Group[] = [];
  const units: THREE.Group[] = [];
  const front = fold ? makeFront() : null;
  if (front) scene.add(front);
  for (let i = 0; !museum && i < 3; i++) {
    if (yard) {
      const module = berth(i);
      module.position.set(i === 1 ? -14 : 14, 3, Z[i]);
      scene.add(module);
      units.push(module);
      module.visible = !!(log.modules & (1 << i));
    }
    for (let lane = 0; lane < (ruins ? 3 : 1); lane++) {
      const g = gate(ruins ? lane : i, id);
      const x = ruins ? lanes[lane] : yard ? (i === 1 ? -4 : 4) : fold ? 0 : [0, 4, -3][i];
      g.position.set(x, ruins ? 3 : fold ? 4 : yard ? 3 : [3, 4.7, 2.8][i], Z[i]);
      if (yard) g.visible = !units[i].visible;
      scene.add(g);
      gates.push(g);
    }
  }
  const haze = air(ctx, scene, gates, id);
  const lamp = new THREE.PointLight(0x6ddee6, 25, 11, 2);
  scene.add(lamp);
  let age = 0,
    cursor = 0,
    flash = 0,
    finished = false,
    caught = 0,
    wrong = 0,
    quiet = 0;
  let message = '',
    feedback = '';
  const gaze = new THREE.Vector3();
  function moveCamera(dt: number) {
    const look = ctx.input.look;
    const side = THREE.MathUtils.clamp(look.x + look.keys.x, -1, 1);
    const pitch = THREE.MathUtils.clamp(look.y + look.keys.y, -1, 1);
    const yaw = side * 1.25;
    eye.position.set(
      THREE.MathUtils.clamp(pos.x - Math.sin(yaw) * 4.7, -8.3, 8.3),
      THREE.MathUtils.clamp(pos.y + 1.45 + 2.6 * pitch, 1.3, 9.2),
      pos.z + Math.cos(yaw) * 4.7,
    );
    gaze.set(pos.x + 2.8 * side, pos.y + 0.12 - pitch * 1.5, pos.z - 4.6);
    eye.lookAt(gaze);
    suit.group.position.copy(pos);
    suit.group.position.y -= 0.88;
    suit.group.rotation.z = ctx.reducedMotion ? 0 : -velocity.x * 0.029;
    suit.group.rotation.x = ctx.reducedMotion ? 0 : velocity.z * 0.044;
    suit.group.rotation.y = Math.atan2(-velocity.x, 8 - velocity.z * 0.5);
    suit.animate(dt, velocity.length(), 0.4 + Math.abs(velocity.y) * 0.12, ctx.reducedMotion);
    lamp.position.set(pos.x, pos.y + 1, pos.z - 1.6);
  }
  function notify(text: string) {
    feedback = text;
    flash = 2.1;
    ctx.events.emit('ui:notice', { text });
  }
  function write() {
    if (!save(log)) notify('Progress is available for this visit only.');
  }
  function complete(text: string) {
    finished = true;
    if (front) front.visible = false;
    award();
    write();
    notify(text);
  }
  function next(i: number) {
    if (ruins) {
      const row = cursor * 3;
      if (i !== row + ORDER[cursor]) {
        wrong++;
        velocity.z = 5.4;
        pos.z = Z[cursor] + 3.6;
        quiet = 0.65;
        notify('Wrong gate. Match the symbol count.');
        return;
      }
      for (let j = 0; j < 3; j++) gates[row + j].visible = false;
    } else if (yard) {
      if (!build(log, i)) {
        quiet = 2.6;
        notify('Bring one drive core and one mineral per module.');
        return;
      }
      units[i].visible = true;
      gates[i].visible = false;
      notify(MODULES[i] + ' online');
      if (log.modules === 7) complete('Station online. All three berths are fitted.');
      else {
        award();
        write();
      }
      return;
    } else {
      gates[i].visible = false;
      if (!fold) {
        recover(log, id, world);
        write();
      }
    }
    cursor++;
    if (cursor === 3) {
      if (ruins) {
        log.open = true;
        complete('Passage open. Beyond the fold is now in Expeditions.');
      } else if (fold) {
        log.escapes = Math.min(999, log.escapes + 1);
        complete('Clear of the collapse. Flight logged.');
      } else
        complete(id === 'wreck' ? 'Freighter recovered. Drive cores secured.' : 'Mineral survey complete. Samples secured.');
    } else
      notify(
        ruins
          ? 'Seal released'
          : fold
            ? 'Shield cleared'
            : id === 'wreck'
              ? 'Drive core secured'
              : ORE[world] + ' collected',
      );
  }
  function guide() {
    if (museum) return museum.nearest(pos)?.label ?? 'Fly toward a display to inspect it';
    if (flash > 0) return feedback;
    if (finished || (yard && log.modules === 7))
      return (
        (yard ? 'Station complete' : ruins ? 'Passage unlocked' : fold ? 'Escape complete' : 'Survey complete') +
        ' · Return to the rover'
      );
    if (yard && (!log.cores || !log.ore)) return 'Construction needs a core and a mineral · Explore the wreck and cave';
    let i = ruins ? cursor * 3 + ORDER[cursor] : cursor;
    if (yard) {
      i = -1;
      for (let k = 0; k < 3; k++)
        if (
          gates[k].visible &&
          (i < 0 || gates[k].position.distanceToSquared(pos) < gates[i].position.distanceToSquared(pos))
        )
          i = k;
    }
    const q = gates[i].position;
    const dx = q.x - pos.x,
      dz = pos.z - q.z,
      dy = q.y - pos.y;
    const horizontal = Math.abs(dx) < 1.5 ? '' : dx < 0 ? ' · Left' : ' · Right';
    const vertical = Math.abs(dy) < 1.8 ? '' : dy > 0 ? ' · Rise' : ' · Sink';
    const range = dz < -1.8 ? ' · Reverse ' : ' · ';
    const aim = yard
      ? MODULES[i]
      : ruins
        ? ORDER[cursor] + 1 + ' ' + GLYPHS[ORDER[cursor]]
        : fold
          ? 'Shield ' + (cursor + 1) + '/3'
          : (id === 'cave' ? ORE[world] : 'Core') + ' ' + (cursor + 1) + '/3';
    const time = front ? ' · ' + Math.max(0, Math.ceil(front.position.z - pos.z)) + ' m lead' : '';
    return aim + range + Math.round(pos.distanceTo(q)) + ' m' + horizontal + vertical + time;
  }
  function update(dt: number) {
    age += dt;
    flash -= dt;
    quiet -= dt;
    const { throttle, steer, boost, hop, brake } = ctx.input.state;
    const gain = boost ? 14 : 8.5;
    const drag = 1 - Math.exp(-5.2 * dt);
    velocity.x += (-steer * gain - velocity.x) * drag;
    velocity.z += (-throttle * gain - velocity.z) * drag;
    velocity.y += (((hop ? 1 : 0) - (brake ? 1 : 0)) * 6 - velocity.y) * drag;
    if (front && !finished) {
      front.position.z -= dt * (ctx.reducedMotion ? 0.85 : 1.75);
      if (front.position.z - pos.z < 7) velocity.z += dt * 6;
      if (front.position.z <= pos.z) {
        caught++;
        pos.set(0, 2, 7);
        velocity.set(0, 0, 0);
        cursor = 0;
        front.position.z = 24;
        for (const g of gates) g.visible = true;
        notify('Caught in the surge. Launch again.');
      }
    }
    pos.addScaledVector(velocity, dt);
    pos.x = THREE.MathUtils.clamp(pos.x, -7.05, 7.05);
    pos.y = THREE.MathUtils.clamp(pos.y, 1, 7.65);
    pos.z = THREE.MathUtils.clamp(pos.z, -51, 9);
    if (museum && Math.abs(pos.x) > 2.6 && pos.y < 5) {
      for (const board of museum.sites) {
        if (Math.abs(pos.z - board.z) < 0.78) pos.z = board.z + (pos.z > board.z ? 0.78 : -0.78);
      }
    }
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      if (!g.visible) continue;
      if (fold) g.position.x = ctx.reducedMotion ? 0 : 2.4 * Math.sin(0.7 * age + i * 1.5);
      if (!ctx.reducedMotion) g.rotation.z = ruins ? 0 : 0.32 * age;
      if (finished || quiet > 0 || (!yard && (ruins ? Math.floor(i / 3) : i) !== cursor)) continue;
      if (g.position.distanceToSquared(pos) < (fold ? 10.8 : 5.6)) next(i);
      else if ((ruins || fold) && pos.z < g.position.z - 0.9) {
        pos.z = g.position.z + 1.6;
        velocity.z = 2;
      }
    }
    haze.tick(pos, age);
    map(age, pos);
    moveCamera(dt);
  }
  if (front) front.position.set(0, 4, 23);
  moveCamera(0);
  map(0, pos);
  haze.tick(pos, 0);
  const view = await makeView(ctx, scene, eye, gpu);
  let lastRead = -1;
  return {
    id,
    title: MISSIONS[id][0],
    get exhibit() {
      return museum?.nearest(pos)?.detail;
    },
    get canvas() {
      return view.canvas;
    },
    get webgpu() {
      return view.webgpu;
    },
    get status() {
      if (age - lastRead > 0.22) {
        message = guide();
        lastRead = age;
      }
      return message;
    },
    update,
    render: view.render,
    debug: {
      get position() {
        return pos;
      },
      get cursor() {
        return cursor;
      },
      get finished() {
        return finished;
      },
      get wrong() {
        return wrong;
      },
      get caught() {
        return caught;
      },
      targets: gates.map((g) => g.position),
    },
    dispose() {
      view.dispose();
      museum?.dispose();
      suit.dispose();
      haze.dispose();
      release(scene);
    },
  };
}

/** Walkable spaces measured from the airlock. Travel is north, along negative Z.
 * Leave the centre lane clear of solids. Berths and moving gates are separate meshes.
 */
import * as THREE from 'three';
import { kit, tug, BLUE, DARK, GOLD, RED, STEEL, WHITE } from './workshop';
import { shell, type Shell } from './tunnel';
import type { Mission } from './log';

async function excavate(seed: number, detailed: boolean): Promise<Shell> {
  let worker: Worker | undefined;
  try {
    const w = (worker = new Worker(new URL('./tunnel.worker.ts', import.meta.url), { type: 'module' }));
    return await new Promise<Shell>((resolve, reject) => {
      w.onmessage = (result) => resolve(result.data);
      w.onerror = reject;
      w.postMessage({ seed, detailed });
    });
  } catch {
    return shell(seed, false);
  } finally {
    worker?.terminate();
  }
}

function stars(scene: THREE.Scene, fold: boolean) {
  const data = new Float32Array(1600 * 3);
  for (let i = 0; i < data.length; i += 3) {
    const phi = i * 2.39996;
    const y = (2 * i) / data.length - 1;
    const r = Math.sqrt(1 - y * y) * 178;
    data[i] = r * Math.cos(phi);
    data[i + 1] = y * 178;
    data[i + 2] = r * Math.sin(phi);
  }
  const points = new THREE.BufferGeometry();
  points.setAttribute('position', new THREE.BufferAttribute(data, 3));
  scene.add(
    new THREE.Points(points, new THREE.PointsMaterial({ color: 0xe5eeff, size: 1.6, sizeAttenuation: false, fog: false })),
  );
  const geo = new THREE.SphereGeometry(1, 64, 36);
  const pos = geo.getAttribute('position');
  const bands = new Float32Array(pos.count * 3);
  const tint = new THREE.Color(),
    rim = new THREE.Color(fold ? 0xff7a39 : 0x80efed);
  const base = new THREE.Color(fold ? 0x330b34 : 0x182358);
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i),
      x = pos.getX(i);
    const air = h + 0.011 * Math.cos(x * 13 + h * 5) + 0.009 * Math.cos(x * 29 - h * 21);
    const wave = 0.33 + Math.sin(air * 29) * 0.19 + Math.cos(air * 186) * 0.04 + Math.sin(air * 12) * 0.2;
    const sunlight = THREE.MathUtils.clamp(-0.51 * x + 0.79 * h + 0.46, 0.1, 1.15);
    tint
      .copy(base)
      .lerp(rim, wave)
      .multiplyScalar(sunlight)
      .toArray(bands, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(bands, 3));
  const planet = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  planet.scale.setScalar(36);
  planet.position.set(fold ? 0 : 32, fold ? 5 : 18, -114);
  planet.rotation.z = -0.29;
  const belt = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.6, 96),
    new THREE.MeshBasicMaterial({
      color: fold ? 0xff9847 : 0x94acf3,
      side: THREE.DoubleSide,
      fog: false,
      opacity: 0.6,
      transparent: true,
    }),
  );
  belt.rotation.x = 1.31;
  planet.add(belt);
  scene.add(planet);
  return planet;
}

export function berth(i: number) {
  const { piece: p, finish } = kit();
  p('spar', STEEL, 0, 0, 0, 3.6, 7, 3.6, Math.PI / 2);
  for (let j = -3; j <= 3; j++) p('spar', j % 2 ? WHITE : DARK, j, 0, 0, 3.91, 0.76, 3.91, Math.PI / 2);
  for (const side of [-1, 1]) {
    if (i === 0) {
      p('plate', STEEL, 0, 0, side * 5, 0.26, 0.26, 10);
      for (let j = 0; j < 5; j++) p('plate', 0x445ab0, 0, 0.2, side * (2.72 + j * 1.54), 6.7, 0.15, 1.45);
    } else if (i === 1) {
      for (let k = -1; k <= 1; k++) p('strip', GOLD, 2 * k, 0.25, side * 1.92, 0.72, 0.7, 0.2);
      p('spar', WHITE, 0, side * 2, 0, 3.9, 1.65, 3.9);
    } else {
      p('spar', STEEL, 0, 2, 0, 1.6, 3, 1.6);
      p('round', BLUE, 0, 3, 0, 5.6, 4.2, 5.6);
      p('plate', WHITE, 0, 1.5, side * 2.2, 7.7, 0.3, 0.66);
    }
    p('strip', BLUE, side * 3.7, 0, 0, 0.25, 2.5, 2.5);
  }
  return finish('Orbital module ' + i);
}

export async function scenery(scene: THREE.Scene, id: Mission, seed: number, detail: boolean, calm: boolean) {
  const { piece: p, finish } = kit();
  const cave = id === 'cave',
    wreck = id === 'wreck',
    fold = id === 'fold';
  const background = new THREE.Color(cave ? 0x0f1834 : fold ? 0x200d2b : 0x060d23);
  scene.background = background;
  scene.fog = new THREE.FogExp2(background, cave ? 0.024 : 0.009);
  scene.add(new THREE.HemisphereLight(0xc1e6ff, 0x615087, 1.65));
  const key = new THREE.DirectionalLight(0xffe2b7, 2.4);
  key.position.set(-5, 10, -4);
  const edge = new THREE.DirectionalLight(0x72dfff, 1.7);
  edge.position.set(3, 2, 5);
  scene.add(key, edge);
  const planet = cave ? null : stars(scene, fold);
  const tender = wreck || id === 'yard' ? tug(true) : null;
  const cargo = id === 'yard' ? tug() : null;
  if (tender) scene.add(tender);
  if (cargo) {
    scene.add(cargo);
    // Two cargo berths just above the yard. The tug slows into the cradle,
    // waits on its clamps and cruises to the opposite end of the transfer rail.
    for (const end of [-1, 1]) {
      const x = 30 * end;
      p('plate', STEEL, x, 9, -32, 17, 1.2, 12);
      for (const edge of [-1, 1]) {
        p('plate', DARK, x + edge * 6, 7, -32, 1.4, 12, 2);
        p('strip', BLUE, x + edge * 6, 13, -32, 1.44, 0.4, 2.04);
        for (let j = 0; j < 4; j++) p('strip', GOLD, x - 5.5 + j * 3.6, 9.65, -32 + edge * 5.6, 1.4, 0.12, 0.28);
      }
    }
  }
  const arc = tender
    ? new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: 0xffd287 }))
    : null;
  if (arc && tender) {
    arc.position.set(0.93, -0.64, -0.73);
    tender.add(arc);
  }
  let plants: THREE.InstancedMesh | undefined;
  const jig = new THREE.Object3D();
  if (cave) {
    const stone = await excavate(seed, detail);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(stone.xyz, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(stone.color, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })));
    p('plate', 0x193253, 0, -0.56, -24, 24, 1, 80);
    for (let k = 0; k < 170; k++) {
      const z = 11 - ((k * 0.754877666) % 1) * 69;
      const x = Math.sin(k * 293.47) * 9;
      p(
        'round',
        k % 3 === 1 ? 0x27476a : 0x122338,
        x,
        -0.11,
        z,
        1.21 + Math.sin(k),
        0.28,
        1.93 + Math.cos(k),
        0,
        0,
        k * 2.1,
      );
      if (k % 4 === 0) p('light', BLUE, x, 0.05, z, 0.056, 0.1, 0.11);
    }
    const amount = detail ? 156 : 80;
    plants = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.5),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      amount,
    );
    plants.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    plants.frustumCulled = false;
    scene.add(plants);
    for (let i = 0; i < amount; i++) {
      plants.setColorAt(i, new THREE.Color(i % 3 ? 0x3ae1e6 : 0xf99aca));
      const side = i % 2 ? 1 : -1,
        z = 10 - (i * 68) / amount;
      const x = side * (9.6 + Math.sin(i * 56));
      p('shard', i % 2 ? 0x352f6a : 0x356f8b, x, 1.5, z, 1.8, 4 + 2 * Math.cos(i * 9), 2, side * 0.31);
      const h = 1.5 + 0.76 * Math.sin(i * 11.5);
      p('light', i % 4 ? 0x27e0d0 : 0xfa90a3, x, 6 + 2 * Math.sin(i), z, 0.42, h, 0.33, side * 0.4);
      p('spar', 0x164575, x, 5.74 + 2 * Math.sin(i), z, 0.09, 1.12, 0.09, side * 0.61);
      if (i % 5 === 0) {
        const stem = side * (6.52 + 1.41 * Math.cos(i * 1.75));
        p('spar', 0x256582, stem, 0.6 * h, z, 0.16, h * 1.42, 0.16);
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          p(
            'shard',
            k % 2 ? 0x8eddd9 : 0x3186ad,
            stem + Math.sin(a) * 0.38,
            h * 1.2,
            z + Math.cos(a) * 0.38,
            0.45,
            1.18,
            0.28,
            0.8,
            0.2,
            a,
          );
        }
        p('light', 0xffb178, stem, h * 1.52, z, 0.5, 0.8, 0.5);
      }
      if (i % 3 === 0) p('shard', 0x7045a1, x * 0.66, 10.3, z, 1.3, 4.4, 1.1);
    }
  } else if (wreck || id === 'yard') {
    for (let i = 0; i < 18; i++) {
      const z = 11 - i * 4;
      p('plate', i % 2 ? 0x273b53 : 0x293e5a, 0, -0.38, z, 19.8, 0.74, 3.88);
      for (let j = -2; j <= 2; j++) {
        p('plate', 0x152641, j * 2.06, 0.008, z, 0.043, 0.02, 3.88);
        p('plate', STEEL, j * 2.06 + 0.2, 0.01, z - 1.6, 0.12, 0.02, 0.18);
      }
      for (const s of [-1, 1]) {
        p('plate', DARK, s * 6.6, 0, z, 2.4, 0.12, 3.95);
        p('strip', i % 3 ? BLUE : GOLD, s * 5.28, 0.08, z, 0.11, 0.06, 3.74);
        for (let j = 0; j < 6; j++) p('plate', STEEL, s * 6.6, 0.08, z - 1.6 + j * 0.6, 2.24, 0.1, 0.3);
        p('strip', WHITE, s * 0.47, 0.04, z, 0.16, 0.06, 1.36, 0, 0, s * 0.54);
        if (!wreck) {
          p('plate', DARK, s * 9, 0.28, z, 0.75, 0.65, 3.94);
          if (i % 2 === 0) p('strip', GOLD, s * 9, 0.62, z, 0.46, 0.1, 2.8);
          continue;
        }
        p('plate', DARK, s * 9.6, 5, z, 0.85, 11, 0.84);
        p('plate', STEEL, s * 8.75, 9.14, z, 0.96, 4.4, 0.92, s * 0.72);
        p('strip', i % 4 ? BLUE : RED, s * 9.13, 4, z, 0.1, 4.6, 0.29);
        if (i % 5 !== 2 && (s < 0 || i % 4 === 0)) {
          p('plate', STEEL, s * 10.04, 5.25, z, 0.4, 11, 4.1);
          for (let k = 0; k < 5; k++) p('plate', i % 3 ? DARK : 0x985437, s * 9.82, 1 + k * 2.13, z + 1.5, 0.25, 1.9, 2.31);
        }
        if (i % 3 === 1) {
          p('plate', 0xcc623b, s * 8.7, 1, z - 1.7, 1.8, 2.3, 2.4);
          for (const k of [-1, 1]) {
            p('plate', STEEL, s * 8.7, 1, z - 1.7 + k * 0.96, 1.89, 2.4, 0.19);
            p('plate', DARK, s * 8.7, 1 + k * 0.86, z - 1.7, 1.88, 0.22, 2.46);
          }
          p('strip', GOLD, s * 8.7, 1.48, z - 0.48, 0.84, 0.1, 0.07);
        }
        p('spar', STEEL, s * 4.5, 10.35, z, 0.53, 4.1, 0.53, 0, Math.PI / 2);
      }
      if (wreck) {
        p('plate', 0x283341, 0, 11.3, z, 20, 0.7, 3.9);
        p('plate', DARK, 0, 10.9, z, 18, 0.77, 0.75);
        p('strip', i % 4 ? WHITE : GOLD, 0, 10.46, z, 6.6, 0.13, 0.32);
      }
    }
  } else {
    // Towers in pairs frame the flight lane. The scale opens up beyond the portal.
    for (let i = 0; i < 32; i++) {
      const z = 15 - i * 3.1,
        side = i % 2 ? 1 : -1,
        x = side * (13 + Math.cos(i * 9) * 2);
      const h = 6 + 8 * (1 + Math.sin(i * 3));
      p('plate', fold ? 0x5e284b : 0x315163, x, -5, z, 3.5, h, 3.8, side * 0.17);
      p('strip', fold ? RED : GOLD, x, h * 0.5 - 4.8, z, 3.6, 0.33, 3.86, side * 0.17);
      p('shard', 0x7087ac, x, 13, z, 3.5, 7, 3.5);
      p('light', fold ? 0xf78ead : BLUE, x, 9, z, 1.32, 2.4, 1.32);
      if (i % 4 === 0) p('band', fold ? 0xc0366e : 0x3b87a0, 0, 4, z, 13, 13, 2);
    }
    if (!fold) p('plate', 0x1b3750, 0, -0.54, -20, 18, 1, 84);
  }
  scene.add(finish(id + ' structure'));
  return function move(t: number, eye: THREE.Vector3) {
    if (calm) t *= 0.22;
    if (planet) planet.rotation.y = t * 0.006;
    if (cargo) {
      const travel = Math.min(1, (t % 18) / 14);
      const u = travel * travel * (3 - 2 * travel);
      const sign = Math.floor(t / 18) % 2 === 0 ? 1 : -1;
      const arc = Math.sin(u * Math.PI);
      cargo.position.set(sign * (30 - 60 * u), 11.4 + arc * 4.5, -32 + arc * 7.5);
      cargo.rotation.y = sign * (Math.PI / 2 + ((t % 18) - 14 > 0 ? (((t % 18) - 14) * Math.PI) / 4 : 0));
    }
    if (tender) {
      const leg = t % 12,
        amt = Math.min(1, leg / 8);
      const from = Math.floor(t / 12) % 2 === 0 ? 1 : -1;
      const working = leg > 8;
      tender.position.set(-7.37, 2.46 + Math.sin(t) * 0.09, -19 + 16 * from * Math.cos(amt * Math.PI));
      tender.rotation.y = 1.4 + 0.3 * Math.sin(t * 0.4);
      tender.rotation.z = 0.08 * Math.sin(t * 1.9);
      if (arc) {
        arc.visible = working;
        arc.scale.setScalar(calm ? 0.8 : 1 + 0.19 * Math.sin(t * 8));
      }
    }
    if (plants) {
      for (let i = 0; i < plants.count; i++) {
        const x = (i % 2 ? 1 : -1) * (6.5 + 1.3 * Math.sin(i * 9)),
          z = 10 - (i * 68) / plants.count;
        const dx = x - eye.x,
          dz = z - eye.z;
        const response = Math.max(0, 1 - (dx * dx + dz * dz + eye.y * eye.y) / 30);
        const h = 1.12 + 0.61 * Math.cos(i * 2.3);
        const lean = 0.24 * Math.cos(t * 1.8 + i) - dx * response * 0.43;
        jig.position.set(x - h * 0.45 * Math.sin(lean), h * 0.43, z);
        jig.scale.set(0.19, h, 0.21);
        jig.rotation.z = lean;
        jig.updateMatrix();
        plants.setMatrixAt(i, jig.matrix);
      }
      plants.instanceMatrix.needsUpdate = true;
    }
  };
}

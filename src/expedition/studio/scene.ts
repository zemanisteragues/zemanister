/**
 * The flight recorder is a miniature on a survey grid. A second camera projects
 * the recorded three-dimensional path and a compound solid rover into a canvas.
 * Using a small software projection keeps the live WebGL scene and camera intact.
 */
import { Box3, Quaternion, Vector3 } from 'three';
import { HZ, STRIDE, type Take } from './takes';

function landscape() {
  const sky = document.createElement('canvas');
  sky.width = 960;
  sky.height = 500;
  const c = sky.getContext('2d')!;
  const dusk = c.createLinearGradient(0, 0, 0, 500);
  dusk.addColorStop(0, '#030919');
  dusk.addColorStop(0.4, '#152f51');
  dusk.addColorStop(0.64, '#0e2139');
  dusk.addColorStop(1, '#040b18');
  c.fillStyle = dusk;
  c.fillRect(0, 0, 960, 500);
  for (let i = 1; i < 430; i++) {
    c.fillStyle = i % 4 ? '#b5d8ff88' : '#efffff';
    c.fillRect((i * 311.73) % 960, (i * i * 0.347) % 250, i % 7 ? 1 : 2, 1);
  }
  const glow = c.createRadialGradient(700, 100, 15, 700, 100, 260);
  glow.addColorStop(0, '#fdc394bb');
  glow.addColorStop(0.44, '#ec795e48');
  glow.addColorStop(1, '#ab536400');
  c.fillStyle = glow;
  c.fillRect(420, 0, 540, 400);
  const planet = c.createRadialGradient(812, 104, 20, 812, 104, 150);
  planet.addColorStop(0, '#081225');
  planet.addColorStop(0.72, '#221c38');
  planet.addColorStop(0.96, '#f29069');
  planet.addColorStop(1, '#ffe9bb');
  c.fillStyle = planet;
  c.beginPath();
  c.arc(770, 83, 106, 0, 2 * Math.PI);
  c.fill();
  for (let j = 0; j < 3; j++) {
    c.fillStyle = ['#202740', '#18283e', '#0e1b30'][j];
    c.beginPath();
    c.moveTo(0, 300);
    for (let x = 0; x <= 970; x += 10) {
      c.lineTo(x, 173 + j * 24 + 18 * Math.sin(0.012 * x + j) + 10 * Math.sin(x * 0.081 + j) + 6 * Math.sin(x + j));
    }
    c.lineTo(970, 300);
    c.fill();
  }
  const mist = c.createLinearGradient(0, 205, 0, 310);
  mist.addColorStop(0, '#0c1b2f00');
  mist.addColorStop(0.38, '#2f597f77');
  mist.addColorStop(0.88, '#0f2239');
  mist.addColorStop(1, '#0f223900');
  c.fillStyle = mist;
  c.fillRect(0, 205, 960, 106);
  return sky;
}

/** A box loft for each solid and twelve facets around each wheel. */
function model() {
  const faces: { local: Vector3[]; projected: Vector3[]; color: string; depth: number }[] = [];
  function face(color: string, ...local: Vector3[]) {
    faces.push({ local, projected: local.map(() => new Vector3()), color, depth: 0 });
  }
  function box(x: number, y: number, z: number, w: number, h: number, l: number, top: string, side: string, end: string) {
    const p = Array.from({ length: 8 }, (_, i) =>
      new Vector3(x + (i & 1 ? w : -w) / 2, y + (i & 2 ? h : -h) / 2, z + (i & 4 ? l : -l) / 2));
    face(top, p[2], p[3], p[7], p[6]);
    face('#101825', p[0], p[1], p[5], p[4]);
    for (const i of [0, 1]) face(side, p[i], p[i+2], p[i+6], p[i+4]);
    for (const i of [0, 4]) face(end, p[i], p[i+1], p[i+3], p[i+2]);
  }
  box(0, 0, 0, 1.66, 0.63, 2.8, '#eef8fb', '#8296a9', '#53788c');
  box(0, 0.43, 0.4, 1.42, 0.27, 1.58, '#ffb253', '#fa6729', '#bd4820');
  box(0, 0.66, -0.7, 0.23, 0.93, 0.24, '#eeeeee', '#627285', '#31425a');
  box(0, 1.1, -0.7, 1.15, 0.44, 0.56, '#f8fafb', '#8296a9', '#25374b');
  for (const side of [-1, 1]) {
    box(side * 0.29, 1.1, -1.0, 0.25, 0.2, 0.05, '#adfefd', '#48ccde', '#afffff');
    box(side * 0.52, 0.08, 1.46, 0.29, 0.16, 0.12, '#ffab67', '#ff7e48', '#ff582f');
    for (const z of [-0.93, 0.93]) {
      const rim = (x: number, r: number) => Array.from({ length: 12 }, (_, i) =>
        new Vector3(side * x, -0.32 + r * Math.sin(Math.PI * i / 6), z + r * Math.cos(Math.PI * i / 6)));
      const inner = rim(0.78, 0.47);
      const outer = rim(1.25, 0.47);
      for (let i = 0; i < 12; i++) {
        const j = (i + 1) % 12;
        face(i % 2 ? '#1b293a' : '#122033', inner[i], inner[j], outer[j], outer[i]);
      }
      face('#0a1020', ...outer);
      face('#b5c9cf', ...rim(1.27, 0.29));
      face('#394b5c', ...rim(1.29, 0.19));
      face('#ff955c', ...rim(1.31, 0.09));
    }
  }
  return faces;
}

export function createScene(canvas: HTMLCanvasElement, title: string) {
  const c = canvas.getContext('2d')!;
  const sky = landscape();
  const grid = c.createLinearGradient(0, 140, 0, 500);
  grid.addColorStop(0, '#81d5ff00');
  grid.addColorStop(0.55, '#81d5ff33');
  grid.addColorStop(1, '#81d5ff15');
  const rover = model();
  const bounds = new Box3();
  const at = new Vector3(), center = new Vector3(), right = new Vector3(), up = new Vector3(), eye = new Vector3();
  const point = new Vector3(), scratch = new Vector3(), q = new Quaternion(), next = new Quaternion();
  let distance = 12;
  let heading = 0;
  let current: Take | undefined;
  let span = 0;
  let floor = 0;

  function project(v: Vector3) {
    v.sub(center);
    const depth = distance - v.dot(eye);
    const size = 580 / Math.max(0.2, depth);
    return v.set(480 + v.dot(right) * size, 280 - v.dot(up) * size, depth);
  }
  function path(data: Float32Array, end: number, color: string, width: number) {
    c.beginPath();
    let first = true;
    for (let i = 0; i <= end; i++) {
      project(point.fromArray(data, i * STRIDE));
      if (point.z < 1) { first = true; continue; }
      if (first) c.moveTo(point.x, point.y);
      else c.lineTo(point.x, point.y);
      first = false;
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }

  return function draw(take: Take, seconds: number, angle: number, route: number, trailer: boolean, compact: boolean) {
    const data = take.poses;
    if (current !== take) {
      current = take;
      bounds.makeEmpty();
      for (let i = 0; i < take.count; i++) bounds.expandByPoint(point.fromArray(data, i * STRIDE));
      span = bounds.getSize(point).length();
      floor = bounds.min.y - 0.8;
      point.set(0, 0, 1).applyQuaternion(q.fromArray(data, 3));
      heading = Math.atan2(point.x, point.z);
    }
    const frame = Math.min(seconds * HZ, take.count - 1);
    const i = Math.floor(frame);
    const a = i * STRIDE;
    const b = Math.min(i + 1, take.count - 1) * STRIDE;
    at.fromArray(data, a).lerp(point.fromArray(data, b), frame - i);
    q.fromArray(data, a + 3).slerp(next.fromArray(data, b + 3), frame - i);
    distance = 10 + (Math.max(16, span * 1.65) - 10) * route;
    bounds.getCenter(center).lerp(at, 1 - route);
    const yaw = heading + angle;
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    eye.set(Math.sin(yaw), 0.34 + route * 0.56, Math.cos(yaw)).normalize();
    up.crossVectors(eye, right);
    // Keep the authored composition while rasterizing geometry and lettering
    // directly into the display-sized backing store.
    c.setTransform(canvas.width / 960, 0, 0, canvas.height / 500, 0, 0);
    c.drawImage(sky, 0, 0);
    const step = route > 0.5 ? Math.max(3, Math.ceil(span / 12)) : 3;
    const cx = Math.round(center.x / step) * step, cz = Math.round(center.z / step) * step;
    c.strokeStyle = grid;
    c.lineWidth = 1;
    c.beginPath();
    for (let j = -20; j <= 20; j++) {
      for (let axis = 0; axis < 2; axis++) {
        const x = (axis ? j : -20) * step + cx;
        const z = (axis ? -20 : j) * step + cz;
        point.set(x, floor, z);
        scratch.set(axis ? x : x + 40 * step, floor, axis ? z + 40 * step : z);
        // Clip the grid to the near plane before the perspective divide.
        const near = distance + center.dot(eye) - 0.25;
        const from = near - point.dot(eye), to = near - scratch.dot(eye);
        if (from <= 0 && to <= 0) continue;
        if (from < 0) point.lerp(scratch, from / (from - to));
        if (to < 0) scratch.lerp(point, to / (to - from));
        project(point);
        project(scratch);
        c.moveTo(point.x, point.y);
        c.lineTo(scratch.x, scratch.y);
      }
    }
    c.stroke();
    path(data, take.count - 1, '#96d5ee62', 2);
    c.shadowColor = '#25fbfa';
    c.shadowBlur = 12;
    path(data, i, '#5df6e7', 4);
    c.shadowBlur = 0;
    const scale = Math.max(1, distance / 32);
    if (data[a + 8]) {
      project(point.set(0, 0, 3.2).multiplyScalar(scale).applyQuaternion(q).add(at));
      project(scratch.copy(at));
      c.strokeStyle = '#a2fcff';
      c.lineWidth = 7;
      c.shadowColor = '#39eaff';
      c.shadowBlur = 16;
      c.beginPath();
      c.moveTo(scratch.x, scratch.y);
      c.lineTo(point.x, point.y);
      c.stroke();
      c.shadowBlur = 0;
    }
    for (const face of rover) {
      let sum = 0;
      for (let j = 0; j < face.local.length; j++) {
        sum += project(face.projected[j].copy(face.local[j]).multiplyScalar(scale).applyQuaternion(q).add(at)).z;
      }
      face.depth = sum / face.local.length;
    }
    rover.sort((a, b) => b.depth - a.depth);
    for (const face of rover) {
      c.beginPath();
      for (const p of face.projected) c.lineTo(p.x, p.y);
      c.fillStyle = face.color;
      c.fill();
    }
    c.fillStyle = '#89f5e2';
    c.font = compact ? 'bold 26px monospace' : 'bold 16px monospace';
    c.fillText(title.toUpperCase() + (trailer ? '   /   MISSION HIGHLIGHT' : '   /   FLIGHT RECORDER'), 32, 42);
    c.fillStyle = '#fff';
    c.font = 'bold 40px sans-serif';
    c.fillText(take.world, 30, 88);
    c.font = compact ? 'bold 30px monospace' : 'bold 21px monospace';
    c.fillText((data[a + 7] * 3.6).toFixed(0) + ' km/h' + (data[a + 8] ? '   BOOST' : data[a + 9] ? '   AIRBORNE' : ''), 32, 458);
    c.fillText(seconds.toFixed(1) + ' s', 845, 458);
    c.fillStyle = '#51e6d7';
    if (take.duration) c.fillRect(0, 495, 960 * seconds / take.duration, 5);
  };
}

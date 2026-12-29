/** The station gallery shares its entries with the Archive. Two display racks per bay.
 * All display lettering, including the journey through a project, uses one map.
 */
import * as THREE from 'three';
import { BLUE, GOLD, DARK, STEEL, kit } from './workshop';
import type { GameContext } from '../types';
import { nodes } from './studio/portfolio';

export function gallery(ctx: GameContext, scene: THREE.Scene) {
  const cases = [
    ...[...ctx.content.experience]
      .reverse()
      .map((e, i) => ({ detail: 'museum:' + i, label: e.org, caption: e.title, links: [e.period] })),
    ...ctx.content.projects.map((p) => ({
      detail: 'project:' + p.id,
      label: p.title,
      caption: 'Project lab',
      links: nodes(p),
    })),
  ];
  const sheet = document.createElement('canvas');
  const cols = 3,
    w = 616,
    h = 200;
  sheet.width = w * cols;
  sheet.height = h * Math.max(1, Math.ceil(cases.length / cols));
  const g = sheet.getContext('2d')!;
  const { piece: p, finish } = kit();
  const xyz: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  const sites: THREE.Vector3[] = [];
  for (let i = 0; i < cases.length; i++) {
    const card = cases[i];
    const side = i % 2 ? -1 : 1;
    const x = side * 5.9,
      z = (-Math.floor(i / 2) * 46) / Math.max(1, Math.ceil(cases.length / 2) - 1);
    const amber = card.detail.startsWith('museum:');
    const ink = amber ? '#ffb568' : '#5ae8e8';
    const tint = amber ? GOLD : BLUE;
    sites.push(new THREE.Vector3(x, 3, z));
    p('plate', DARK, x, 3, z - 0.22, 5.9, 2.18, 0.38);
    p('plate', STEEL, x, 1, z - 0.3, 0.9, 2.4, 0.76);
    p('plate', DARK, x, 0.3, z, 5.68, 0.52, 1.36);
    p('strip', tint, x, 4.13, z - 0.1, 5.86, 0.058, 0.09);
    const u = (i % cols) * w,
      v = Math.floor(i / cols) * h;
    g.save();
    g.translate(u, v);
    g.fillStyle = '#0d192b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = ink;
    g.font = '600 20px monospace';
    g.fillText(('0' + (i + 1)).slice(-2) + '   /   ' + card.caption, 22, 36, w - 44);
    g.font = 'bold 46px sans-serif';
    g.fillStyle = '#eefcff';
    g.fillText(card.label, 22, 96, w - 44);
    const n = card.links.length;
    if (n > 1) {
      g.fillStyle = ink;
      g.fillRect(68, 154, w - 136, 3);
      p('strip', tint, x, 1.27, z, 3.46, 0.05, 0.04);
    }
    for (let j = 0; j < n; j++) {
      const px = (w - 28) / n,
        mid = 14 + px * (j + 0.5);
      g.fillStyle = '#203858';
      g.fillRect(mid - px * 0.45, 129, px * 0.9, 50);
      g.fillStyle = ink;
      g.font = 'bold 19px sans-serif';
      g.textAlign = 'center';
      g.fillText(card.links[j], mid, 161, px * 0.84);
      p('light', tint, x + (mid / w - 0.5) * 5.5, 1.27, z, 0.48, 0.62, 0.48);
    }
    g.restore();
    const at = i * 4;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      xyz.push(x + (a - 0.5) * 5.78, 3 + (b - 0.5) * 1.96, z);
      uv.push((u + a * (w - 2) + 1) / sheet.width, 1 - (v + (1 - b) * (h - 2) + 1) / sheet.height);
    }
    faces.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.BufferGeometry();
  screen.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  screen.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  screen.setIndex(faces);
  scene.add(finish('Exhibits'), new THREE.Mesh(screen, new THREE.MeshBasicMaterial({ map, toneMapped: false })));
  return {
    sites,
    nearest(pos: THREE.Vector3) {
      let nearest = -1,
        best = 11 * 11;
      for (let i = 0; i < sites.length; i++) {
        const d = sites[i].distanceToSquared(pos);
        if (d < best && sites[i].z <= pos.z + 1.5) {
          nearest = i;
          best = d;
        }
      }
      return cases[nearest];
    },
    dispose() {
      map.dispose();
    },
  };
}

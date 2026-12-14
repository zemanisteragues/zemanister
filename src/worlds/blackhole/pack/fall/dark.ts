/**
 * The dark the fall is played in: the well itself (plan.ts `WELL`). A drum of the kit's black
 * with every face turned inward, far enough round the rover that the view never reaches it.
 * Seen from inside it hides the sky, the disc and whatever stands on the world; from outside
 * it is not there, and what shows through it is its own far side: black. So whoever shows it
 * shows it only while the view is in it (descent.ts): from the decks it would be a hole in
 * the stars.
 *
 *   the lid     over the highest the lattice reaches as the rover comes to stand in it
 *   the wall    round it all, clear of the disc's rim
 *   the floor   under the deepest of the lattice when that first shows
 *
 * One mesh, under two hundred triangles, one draw call: drawn with the program the hole's own
 * sphere is drawn with, which is why its geometry carries normals that nothing reads (plan.ts
 * `upNormals`).
 */
import * as THREE from 'three';
import { glow } from '../../../../world/materials';
import { WELL, upNormals } from './plan';

const SIDES = 48;

export function makeDark(): { mesh: THREE.Mesh; dispose(): void } {
  const positions: number[] = [];
  const index: number[] = [];
  /** A ring of corners at the wall's radius and one height; answers with the index of its first. */
  const ring = (y: number): number => {
    const first = positions.length / 3;
    for (let i = 0; i < SIDES; i++) {
      const a = (i / SIDES) * Math.PI * 2;
      positions.push(WELL.x + Math.cos(a) * WELL.radius, y, WELL.z + Math.sin(a) * WELL.radius);
    }
    return first;
  };
  /** The middle of the drum at one height; answers with its index. */
  const middle = (y: number): number => {
    positions.push(WELL.x, y, WELL.z);
    return positions.length / 3 - 1;
  };

  // The lid, facing down: a fan about its middle.
  const lidRim = ring(WELL.top);
  const lidMiddle = middle(WELL.top);
  for (let i = 0; i < SIDES; i++) index.push(lidMiddle, lidRim + i, lidRim + ((i + 1) % SIDES));
  // The wall, facing in.
  const wallTop = ring(WELL.top);
  const wallFoot = ring(WELL.floor);
  for (let i = 0; i < SIDES; i++) {
    const j = (i + 1) % SIDES;
    index.push(wallTop + i, wallFoot + i, wallFoot + j, wallTop + i, wallFoot + j, wallTop + j);
  }
  // The floor, facing up: a fan the other way round.
  const floorRim = ring(WELL.floor);
  const floorMiddle = middle(WELL.floor);
  for (let i = 0; i < SIDES; i++) index.push(floorMiddle, floorRim + ((i + 1) % SIDES), floorRim + i);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // Black needs no facing. Without normals, though, this would be a program of its own, compiled at the fall's first frame.
  geometry.setAttribute('normal', new THREE.BufferAttribute(upNormals(positions.length / 3), 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  // Black that no light, haze or tone curve touches: what the hole itself is drawn with.
  const mesh = new THREE.Mesh(geometry, glow('#000000', 1));
  mesh.name = 'fall-dark';
  // The view is inside it for as long as it is shown.
  mesh.frustumCulled = false;
  return { mesh, dispose: () => geometry.dispose() };
}

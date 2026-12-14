/**
 * The curling sheet as it is drawn on the Rink: the lane, the hack line, the house, the
 * marks that tell a stone how it is doing, the sign over the push-off and the three markers
 * that stay where the stones of a run stopped. Paint and light only: nothing here is solid
 * but the sign posts, which stand outside the lane.
 *
 * Laid out from SHEET (the world's data) and from the stone's own friction, so the speeds
 * painted on the ice are the speeds that work: the lane is a ladder of them, one rung every
 * ten metres, and a stone that matches its dial to each rung stops on the pin.
 */
import * as THREE from 'three';
import type { GameContext } from '../../../types';
import { holo } from '../../../world/materials';
import { Sculpt, paintMaterial, painted } from '../../../world/props';
import { makeGroundText } from '../../../world/text';
import { SHEET } from '../places';
import { GroundPaint } from './paint';
import { sculptStone } from './people';
import { createSideSigns, type SideSign } from './props';
import { ICE, MINT, RING_TEAL, RUBBER_DARK, SIGNAL, WARM, type Breath } from './tones';

const INK = '#17505c';
const X = SHEET.x;
/** Colour of each stone's marker, in the order they are thrown. */
export const STONE_COLORS: readonly string[] = [SIGNAL, MINT, WARM];

export interface RinkArt {
  /** Stand marker `index` where a stone stopped. */
  placeMarker(index: number, x: number, z: number, heading: number): void;
  clearMarkers(): void;
  dispose(): void;
}

/** km/h, to the whole number: what the speedometer shows. */
export function kmh(speed: number): number {
  return Math.round(speed * 3.6);
}

/**
 * `speedAt(d)` is the speed (m/s) a stone has `d` metres short of the pin when it is going to
 * stop on it: what the ice is marked with.
 */
export async function buildRink(ctx: GameContext, parent: THREE.Object3D, speedAt: (metres: number) => number, breath: Breath): Promise<RinkArt> {
  const group = new THREE.Group();
  group.name = 'uranus-rink';
  parent.add(group);
  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  const paint = new GroundPaint(heightAt, 0.03);
  const words = makeGroundText(INK, { name: 'uranus-rink-words' });
  const half = SHEET.half;
  const outer = SHEET.rings[3];

  // The lane: its two sides, up to where they meet the house.
  const meet = SHEET.pin + Math.sqrt(outer * outer - half * half);
  for (const side of [-1, 1]) paint.line(X + side * half, SHEET.south, X + side * half, meet, 0.22, RING_TEAL);
  // The push-off: a box on the rubber, and the centre line from it to the hack line.
  paint.line(X - 2.2, SHEET.start + 2.6, X + 2.2, SHEET.start + 2.6, 0.2, ICE.pale);
  paint.line(X - 2.2, SHEET.start - 2.2, X + 2.2, SHEET.start - 2.2, 0.2, ICE.pale);
  for (const side of [-1, 1]) paint.line(X + side * 2.2, SHEET.start - 2.2, X + side * 2.2, SHEET.start + 2.6, 0.2, ICE.pale);
  for (let z = SHEET.south - 3; z > SHEET.hack + 3; z -= 6) paint.line(X, z, X, z - 3, 0.16, RING_TEAL);

  // The hack line: broad, in signal colour, with its rule and its speed painted before it.
  paint.line(X - half, SHEET.hack, X + half, SHEET.hack, 0.7, SIGNAL);
  words.add('ENGINE OFF', { x: X, z: SHEET.hack + 4.2, heading: 0, length: 1.9 });
  words.add(`${kmh(speedAt(SHEET.hack - SHEET.pin))} KM/H`, { x: X, z: SHEET.hack + 8.6, heading: 0, length: 1.9 });

  // The ladder: every ten metres a rung, and on it the speed a stone should still have there
  // to stop on the pin. Read the dial against the ice, and scrub what is too much.
  const halfway = (SHEET.hack + SHEET.pin) / 2;
  paint.line(X - half, halfway, X + half, halfway, 0.2, RING_TEAL);
  for (let d = 10; d <= 60; d += 10) {
    const z = SHEET.pin + d;
    for (const side of [-1, 1]) {
      paint.line(X + side * (half - 1.6), z, X + side * half, z, 0.18, RING_TEAL);
      words.add(String(kmh(speedAt(d))), { x: X + side * (half - 3.1), z, heading: 0, length: 1.5, squeeze: 0.62 });
    }
  }
  words.add('KM/H', { x: X, z: SHEET.pin + 60, heading: 0, length: 1.1, squeeze: 0.62 });

  // The house: the outer ring, the middle ring, the button and the pin.
  paint.ring(X, SHEET.pin, SHEET.rings[2], outer, RING_TEAL, 56);
  paint.ring(X, SHEET.pin, SHEET.rings[2] - 0.12, SHEET.rings[2], ICE.pale, 56, 0, Math.PI * 2, 0.036);
  paint.ring(X, SHEET.pin, SHEET.rings[0], SHEET.rings[1], SIGNAL, 40);
  paint.ring(X, SHEET.pin, 0, SHEET.rings[0], ICE.pale, 24);
  paint.ring(X, SHEET.pin, 0, 0.28, RUBBER_DARK, 12, 0, Math.PI * 2, 0.04);
  // The cross through the pin, and the back line.
  paint.line(X - outer, SHEET.pin, X - SHEET.rings[1], SHEET.pin, 0.14, ICE.pale, 0.036);
  paint.line(X + SHEET.rings[1], SHEET.pin, X + outer, SHEET.pin, 0.14, ICE.pale, 0.036);
  paint.line(X - outer - 1, SHEET.north, X + outer + 1, SHEET.north, 0.3, RING_TEAL);

  await breath('uranus:rink paint');
  const marks = paint.build();
  const marksMesh = painted(marks);
  marksMesh.castShadow = false;
  marksMesh.name = 'uranus-rink-paint';
  group.add(marksMesh);
  await breath('uranus:rink words');
  // The lettering lies on the ice as the paint does: each corner at the ground's own height.
  const wordMesh = words.build(group);
  if (wordMesh) {
    const corners = wordMesh.geometry.getAttribute('position');
    for (let i = 0; i < corners.count; i++) corners.setY(i, heightAt(corners.getX(i), corners.getZ(i)) + 0.05);
    corners.needsUpdate = true;
  }

  // A column of light over the pin: the target, seen from the push-off.
  const beamGeometry = new THREE.CylinderGeometry(0.08, 0.2, 12, 8, 1, true);
  beamGeometry.translate(0, 6, 0);
  const beam = new THREE.Mesh(beamGeometry, holo(SIGNAL, 0.16));
  beam.name = 'uranus-rink-pin';
  beam.position.set(X, heightAt(X, SHEET.pin), SHEET.pin);
  group.add(beam);

  // The signs, sideways like every sign here: the name over the push-off, the two speeds beside the lane.
  // The two speeds stand where no stone can reach them: a stone is called off the sheet at
  // SHEET.off, and one that ran into a post was held against it for the rest of its slide.
  const beside = X + SHEET.off + 3;
  const signs: SideSign[] = [
    { x: X - 8.6, z: SHEET.south + 9, heading: Math.PI, card: { kicker: 'You are the stone', title: 'The long slide' }, long: 4.4, short: 1.4, clear: 1, both: true, accent: SIGNAL },
    { x: beside, z: SHEET.hack, heading: Math.PI, card: { kicker: 'Hack line · engine off', title: `${kmh(speedAt(SHEET.hack - SHEET.pin))} km/h` }, long: 3.6, short: 1.2, accent: SIGNAL },
    { x: beside, z: halfway, heading: Math.PI, card: { kicker: 'Half way', title: `${kmh(speedAt((SHEET.hack - SHEET.pin) / 2))} km/h` }, long: 3.6, short: 1.2, accent: SIGNAL },
  ];
  await breath('uranus:rink signs');
  const stood = createSideSigns(ctx, signs, 'uranus-rink-signs');
  // Under this site's group, not the world's: the place is hidden until it is whole.
  group.add(stood.object);

  await breath('uranus:rink markers');
  // The three markers: a stone each, in the colour of its turn. One instanced mesh.
  const stone = new Sculpt();
  sculptStone(stone, 0, 0, 0, '#ffffff', 1.7);
  const stoneGeometry = stone.build();
  const markers = new THREE.InstancedMesh(stoneGeometry, paintMaterial(), SHEET.stones);
  markers.name = 'uranus-rink-markers';
  markers.castShadow = true;
  markers.receiveShadow = true;
  markers.frustumCulled = false;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const tint = new THREE.Color();
  for (let i = 0; i < SHEET.stones; i++) {
    markers.setMatrixAt(i, hidden);
    markers.setColorAt(i, tint.set(STONE_COLORS[i % STONE_COLORS.length]).lerp(new THREE.Color('#ffffff'), 0.35));
  }
  group.add(markers);
  const place = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const UP = new THREE.Vector3(0, 1, 0);

  return {
    placeMarker(index, x, z, heading) {
      if (index < 0 || index >= SHEET.stones) return;
      turn.setFromAxisAngle(UP, heading);
      markers.setMatrixAt(index, place.compose(at.set(x, heightAt(x, z), z), turn, one));
      markers.instanceMatrix.needsUpdate = true;
    },
    clearMarkers() {
      for (let i = 0; i < SHEET.stones; i++) markers.setMatrixAt(i, hidden);
      markers.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      stood.dispose();
      words.dispose();
      group.removeFromParent();
      marks.dispose();
      beamGeometry.dispose();
      stoneGeometry.dispose();
      markers.dispose();
    },
  };
}

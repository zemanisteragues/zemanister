/**
 * The tesseract's clock in the world: a printed board over the pad of the present, "Outside"
 * and under it how many years have gone by out there since the rover came in. It hangs under
 * the ceiling at the lane's east end and looks west, at whoever comes down the lane, so that
 * from anywhere in the lane the way home also says what staying costs.
 *
 * A board, not a dial: nothing in here has a hand or a face (tesseract.ts says what stays
 * out). The years tick with the seconds of the HUD's readout (one a second: `INSIDE_RATE`),
 * and whoever counts them hands the words to `set`, which paints only when they differ: one
 * small canvas a second while a rover is inside, nothing otherwise.
 *
 * One draw call, with the program the windows' printed faces are drawn with (the kit's text
 * material, opaque, on a geometry that has normals).
 */
import * as THREE from 'three';
import { makeTextMaterial, makeTextPanelTexture } from '../../../../world/text';
import type { CardData } from '../../../../types';
import { ACCENT } from '../layout';
import { LANE, PAD } from './place';

/** The board: metres across and high, how far its middle hangs over the glass, and the pixels across its print. */
const BOARD = { width: 6, height: 1.5, lift: 9.4, resolution: 768 } as const;
/** What stands over the number. */
const KICKER = 'Outside';

export interface Counter {
  /** The board. The caller adds it to the group it shows and hides. */
  readonly object: THREE.Mesh;
  /** Show `text` under "Outside" ("34 years"). Paints only when it differs from what is there. */
  set(text: string): void;
  dispose(): void;
}

export function makeCounter(): Counter {
  /** One card, repainted in place: only its title ever changes. */
  const card: CardData = { kicker: KICKER, title: '0 years', accent: ACCENT };
  let shown = card.title;
  const panel = makeTextPanelTexture(card, { aspect: BOARD.width / BOARD.height, resolution: BOARD.resolution, accent: ACCENT });
  const material = makeTextMaterial(panel.texture, { transparent: false, decal: true });
  const geometry = new THREE.PlaneGeometry(BOARD.width, BOARD.height);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'tesseract-counter';
  mesh.position.set(PAD.x, LANE.y + BOARD.lift, PAD.z);
  // A plane faces +z: turned a quarter it looks west, its print's left edge to the north, as a traveller heading east reads it.
  mesh.rotation.y = -Math.PI / 2;
  // What is printed, for a test to read without reading the canvas.
  mesh.userData.text = shown;

  return {
    object: mesh,
    set(text) {
      if (text === shown) return;
      card.title = text;
      panel.redraw(card);
      // Only once it is painted: a print that throws is tried again the next time it is asked for.
      shown = text;
      mesh.userData.text = text;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      panel.dispose();
    },
  };
}

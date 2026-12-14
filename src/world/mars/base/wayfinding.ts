/**
 * Finding your way: the arrivals board, the sign and flags at each road mouth, and the paint
 * on the ground that points down the roads.
 *
 *   arrivals board   stands west of the lane, square to it. Its north face is what a visitor
 *                    sees as the lift comes down: the name of the place, and which way the
 *                    three activities lie. Its south face, towards the spawn, carries the
 *                    records of Mars (a screen: see screens.ts).
 *   road signs       one per road out, in the colour of the place it leads to: its name, what
 *                    you do there, chevrons towards the road. The back names the base, for
 *                    whoever is driving home. They break.
 *   pennants         tall flags in the place's colour beside each road just outside the
 *                    disc: the mark to steer for from across the base. They break.
 *   paint            a ring round the spawn with an arrow for each road, a coloured band with
 *                    the place's name across each road mouth, and the way home at its pad.
 */
import { BASE, headingOf, KIT, MOUTHS, ARRIVAL, PAD, SPAWN, besideMouth, spot, SPOTS, type Mouth } from './layout';
import { PAINT_OVER, PAINT_Y } from './pad';
import { hdr, TAU, type V3 } from './sculpt';
import { boxForCap, frameAt, TEXT } from './signage';
import type { ScreenQuad } from './furniture';
import type { Site } from './site';

/* --------------------------------------------------------- arrivals board */

export const BOARD = { width: 6.2, height: 3.0, bottom: 0.95, depth: 0.36 } as const;

/** Returns the rectangle on its south face that the records screen fills. */
export function sculptArrivalsBoard(site: Site): ScreenQuad {
  const { solid, lamps, atlas, signs } = site;
  const here = spot(SPOTS.board.east, SPOTS.board.south);
  // Front (-Z) to the north: the welcome. Back to the south: the records.
  const f = frameAt(here.x, here.z, 0);
  const { width: W, height: H, bottom, depth } = BOARD;
  const mid = bottom + H / 2;
  const top = bottom + H;
  site.stand(here.x, here.z, 0, () => {
    for (const side of [-1, 1]) {
      // Out at the ends, so the braces stand clear of the lettering and of the screen.
      const x = side * (W / 2 - 0.17);
      solid.box(1.0, 0.2, 1.9, KIT.dark, { p: [x, 0.1, 0] });
      solid.box(0.34, top - 0.2, 0.3, KIT.white, { p: [x, 0.2 + (top - 0.2) / 2, 0] });
      for (const face of [-1, 1]) {
        solid.beam([x, 0.2, face * 0.85], [x, 1.9, face * 0.12], 0.1, 0.1, KIT.steel);
        solid.box(0.42, 0.24, 0.66, face === 1 ? KIT.dust : KIT.shade, { p: [x + side * 0.1, 0.32, face * 0.6], r: [0, 1.2 + face * 0.3, 0] });
      }
    }
    solid.box(W, H, depth, KIT.white, { p: [0, mid, 0] });
    solid.box(W + 0.12, 0.2, depth + 0.1, KIT.amber, { p: [0, bottom + 0.02, 0] });
    for (const face of [-1, 1]) solid.box(W - 0.3, H - 0.34, 0.05, KIT.dark, { p: [0, mid + 0.02, face * (depth / 2 + 0.005)] });
    // A shade along the top with a strip lamp under each eave.
    solid.box(W + 0.5, 0.12, depth + 1.2, KIT.white, { p: [0, top + 0.1, 0] });
    solid.box(W + 0.58, 0.06, depth + 1.28, KIT.dark, { p: [0, top + 0.19, 0] });
    for (const face of [-1, 1]) lamps.box(W - 0.5, 0.05, 0.09, hdr(KIT.window, 1.9), { p: [0, top + 0.02, face * (depth / 2 + 0.44)] });
  });
  site.box([here.x, (top + 0.2) / 2, here.z], [W / 2 + 0.2, (top + 0.2) / 2, 0.55]);
  for (const x of [-2.6, 0, 2.6]) site.claim('arrivals board', here.x + x, here.z, 1.15);

  /* The welcome, on the north face. The reader looks south: their left is +X. */
  const z = -(depth / 2 + 0.04);
  const left = W / 2 - 0.42;
  const right = f.dir(-1, 0);
  const up: V3 = [0, 1, 0];
  const kicker = atlas.add('WELCOME TO', TEXT.mono);
  const words = BASE.name.trim().toUpperCase().split(/\s+/);
  const first = atlas.add(words[0] ?? '', TEXT.big);
  const rest = atlas.add(words.slice(1).join(' ') || ' ', TEXT.big);
  const world = atlas.add('MARS', TEXT.mono);
  const what = atlas.add(BASE.subtitle.trim().toUpperCase(), TEXT.mono);
  const room = W - 0.84;
  const cap = 0.66;
  signs.add(kicker, { at: f.point(left, top - 0.4, z), right, up, height: boxForCap(0.15), color: hdr(KIT.amber, 1.2), anchor: 'left' });
  const big = Math.min(boxForCap(cap), room / first.aspect);
  signs.add(first, { at: f.point(left, top - 1.12, z), right, up, height: big, color: '#ffffff', anchor: 'left' });
  const restWidth = signs.add(rest, { at: f.point(left, top - 2.02, z), right, up, height: big, color: '#ffffff', anchor: 'left' });
  // Beside the second word: the world, and what the place is for.
  const aside = left - restWidth - 0.5;
  signs.add(world, { at: f.point(aside, top - 1.9, z), right, up, height: Math.min(boxForCap(0.3), (aside + left - 0.1) / world.aspect), color: hdr(BASE.color, 1.25), anchor: 'left' });
  signs.add(what, { at: f.point(aside, top - 2.22, z), right, up, height: boxForCap(0.11), color: KIT.shade, anchor: 'left' });

  // Along the foot of the face: what there is to do and which way it lies, as the reader stands.
  const stripY = bottom + 0.42;
  const slot = room / Math.max(1, MOUTHS.length);
  site.lamps.pushAt(here.x, here.z, 0);
  MOUTHS.forEach((mouth, i) => {
    const u = -room / 2 + slot * i;
    // The way to the place, seen from the board by someone facing its north face.
    const dx = mouth.zone.center[0] - here.x;
    const dz = mouth.zone.center[1] - here.z;
    const span = Math.hypot(dx, dz) || 1;
    const ax = -dx / span;
    const ay = dz / span;
    const tint = hdr(mouth.zone.color, 1.7);
    // In the board's space the reader's right is -X; "ahead" is drawn as up.
    const at = (du: number, dv: number): V3 => [-(u + 0.24 + du), stripY + dv, z - 0.01];
    site.lamps.beam(at(-ax * 0.16, -ay * 0.16), at(ax * 0.16, ay * 0.16), 0.05, 0.03, tint);
    for (const turn of [-1, 1]) {
      const bx = -ax * 0.766 + turn * ay * 0.643;
      const by = -ay * 0.766 - turn * ax * 0.643;
      site.lamps.beam(at(ax * 0.17, ay * 0.17), at(ax * 0.17 + bx * 0.14, ay * 0.17 + by * 0.14), 0.05, 0.03, tint);
    }
    const label = atlas.add(mouth.zone.subtitle.trim().toUpperCase(), TEXT.display);
    signs.add(label, { at: f.point(-(u + 0.56), stripY, z), right, up, height: boxForCap(0.15), maxWidth: slot - 0.72, color: '#ffffff', anchor: 'left' });
  });
  site.lamps.box(room, 0.03, 0.03, hdr(KIT.amber, 1.5), { p: [0, stripY + 0.23, z - 0.01] });
  site.lamps.pop();

  // The screen on the south face: its reader looks north, so their left is -X.
  const zs = depth / 2 + 0.04;
  const hw = W / 2 - 0.22;
  const hh = H / 2 - 0.24;
  return {
    bottomLeft: f.point(-hw, mid + 0.02 - hh, zs),
    bottomRight: f.point(hw, mid + 0.02 - hh, zs),
    topRight: f.point(hw, mid + 0.02 + hh, zs),
    topLeft: f.point(-hw, mid + 0.02 + hh, zs),
  };
}

/* -------------------------------------------------------------- road signs */

const SIGN = { width: 3.6, height: 1.8, bottom: 1.05, depth: 0.12, post: 1.45 } as const;

/** Which side of its road each sign stands on (+1: the right when driving out), and how far in from the mouth. */
const SIGN_SIDE: Partial<Record<string, { side: 1 | -1; along: number; across: number }>> = {
  canyon: { side: -1, along: -2.4, across: 7.4 },
  mesa: { side: 1, along: 1.2, across: 7.2 },
  // On the right, beside the pennant: the left of this road is where the canyon run's run-off
  // leaves the disc, and a rover that held its line from the finish used to end in this sign.
  dunes: { side: 1, along: 2.5, across: 9.0 },
};

function sculptRoadSign(site: Site, mouth: Mouth): void {
  const { solid, lamps, atlas, signs } = site;
  const where = SIGN_SIDE[mouth.zone.id] ?? { side: 1 as const, along: -1.5, across: 6.8 };
  const here = besideMouth(mouth, where.along, where.side * where.across);
  // Facing the middle of the lane, where its readers come from.
  const heading = headingOf(SPAWN.x - here.x, SPAWN.z - 8 - here.z);
  const f = frameAt(here.x, here.z, heading);
  const { width: W, height: H, bottom, depth, post } = SIGN;
  const top = bottom + H;
  const band = 0.44;
  const bandY = top - 0.1 - band / 2;
  const panelH = H - band - 0.3;
  const panelY = bottom + 0.1 + panelH / 2;
  site.stand(here.x, here.z, heading, () => {
    for (const side of [-1, 1]) {
      solid.box(0.46, 0.12, 0.46, KIT.dark, { p: [side * post, 0.06, 0] });
      solid.box(0.12, top - 0.1, 0.12, KIT.white, { p: [side * post, 0.12 + (top - 0.1) / 2, 0] });
    }
    solid.box(W, H, depth, KIT.white, { p: [0, bottom + H / 2, 0] });
    solid.box(W + 0.1, 0.08, depth + 0.12, KIT.dark, { p: [0, top + 0.04, 0] });
    for (const face of [-1, 1]) {
      const z = face * (depth / 2 + 0.012);
      solid.box(W - 0.2, panelH, 0.03, KIT.dark, { p: [0, panelY, z] });
      // The place's colour on the front, the base's own on the back. Self-lit, so the colour
      // is the same on the face the sun is on and on the one it is not.
      lamps.box(W - 0.2, band, 0.03, hdr(face === -1 ? mouth.zone.color : BASE.color, 0.9), { p: [0, bandY, z] });
    }
  });
  const posts = [-1, 1].map((side) => {
    const p = f.point(side * post, top / 2, 0);
    return site.drum(p, top / 2, 0.08);
  });
  const slab = site.box(f.point(0, bottom + H / 2, 0), [W / 2, H / 2, 0.08], heading);
  for (const x of [-post, 0, post]) {
    const p = f.point(x, 0, 0);
    site.claim(`${mouth.zone.id} sign`, p[0], p[2], 0.5);
  }
  site.carve({
    kind: 'sign',
    region: { x: here.x, z: here.z, halfX: W / 2 + 0.16, halfZ: 0.3, heading, y0: 0, y1: top + 0.3 },
    stumpTop: 0.13,
    colliders: [...posts, slab],
    mass: 24,
  });

  const up: V3 = [0, 1, 0];
  const textWidth = W - 0.6;
  // Front: the reader's left is +X.
  const zf = -(depth / 2 + 0.035);
  const name = atlas.add(mouth.zone.name.trim().toUpperCase(), TEXT.mono);
  const what = atlas.add(mouth.zone.subtitle.trim().toUpperCase(), TEXT.display);
  const front = f.dir(-1, 0);
  signs.add(name, { at: f.point(textWidth / 2, bandY, zf), right: front, up, height: Math.min(boxForCap(0.2), (textWidth - 1.3) / name.aspect), color: KIT.dark, anchor: 'left' });
  signs.add(what, { at: f.point(textWidth / 2, panelY, zf), right: front, up, height: Math.min(boxForCap(0.46), textWidth / what.aspect), color: '#ffffff', anchor: 'left' });
  // Chevrons on the band, pointing at the road: is its mouth to the reader's right or left?
  const toRoad = (mouth.x - here.x) * front[0] + (mouth.z - here.z) * front[2] >= 0 ? 1 : -1;
  lamps.pushAt(here.x, here.z, heading);
  for (let i = 0; i < 3; i++) {
    // The reader's right is -X; the chevrons sit at the right-hand end of the band.
    const u = textWidth / 2 - 0.22 - i * 0.36;
    for (const arm of [-1, 1]) {
      lamps.beam([-(u + toRoad * 0.11), bandY, zf - 0.02], [-(u - toRoad * 0.07), bandY + arm * 0.13, zf - 0.02], 0.07, 0.05, KIT.dark);
    }
  }
  lamps.pop();
  // Back: the way home. The reader's left is -X.
  const zb = depth / 2 + 0.035;
  const home = atlas.add(BASE.name.trim().toUpperCase(), TEXT.display);
  const sub = atlas.add(`${BASE.subtitle.trim().toUpperCase()} AND SHIP`, TEXT.mono);
  const back = f.dir(1, 0);
  signs.add(sub, { at: f.point(-textWidth / 2, bandY, zb), right: back, up, height: Math.min(boxForCap(0.2), textWidth / sub.aspect), color: KIT.dark, anchor: 'left' });
  signs.add(home, { at: f.point(-textWidth / 2, panelY, zb), right: back, up, height: Math.min(boxForCap(0.46), textWidth / home.aspect), color: '#ffffff', anchor: 'left' });
}

/* ---------------------------------------------------------------- pennants */

const PENNANT_H = 5.2;

/** A tall pole flying a long stiff pennant along `heading`'s right-hand side (its own +X). */
function sculptPennant(site: Site, x: number, z: number, heading: number, color: string): void {
  const { solid } = site;
  const f = frameAt(x, z, heading);
  const H = PENNANT_H;
  site.stand(x, z, heading, () => {
    solid.box(0.44, 0.14, 0.44, KIT.dark, { p: [0, 0.07, 0] });
    solid.box(0.34, 0.2, 0.56, KIT.dust, { p: [-0.16, 0.24, 0.04], r: [0, 0.5, 0.08] });
    solid.box(0.34, 0.2, 0.56, KIT.shade, { p: [0.15, 0.24, -0.05], r: [0, -0.6, -0.08] });
    solid.cyl(0.04, 0.065, H - 0.14, 6, KIT.white, { p: [0, 0.14 + (H - 0.14) / 2, 0] });
    solid.cyl(0.09, 0.09, 0.14, 6, KIT.amber, { p: [0, 1.3, 0] });
    solid.ball(0.085, 6, 4, KIT.amber, { p: [0, H + 0.06, 0] });
    solid.prism(
      [
        [0.06, H - 0.16],
        [0.06, H - 1.3],
        [2.25, H - 0.73],
      ],
      0.035,
      color,
    );
    solid.box(0.14, 1.14, 0.05, KIT.white, { p: [0.13, H - 0.73, 0] });
  });
  const pole = site.drum([x, H / 2, z], H / 2, 0.08);
  const foot = site.box([x, 0.09, z], [0.22, 0.09, 0.22], heading);
  const middle = f.point(1.0, 0, 0);
  site.claim('pennant', x, z, 0.3);
  site.carve({
    kind: 'post',
    region: { x: middle[0], z: middle[2], halfX: 1.4, halfZ: 0.34, heading, y0: 0.01, y1: H + 0.3 },
    stumpTop: 0.42,
    colliders: [pole, foot],
    height: H,
    mass: 10,
  });
}

/**
 * Where each road's two pennants stand: metres out along the road from its mouth, and across
 * it (+: the right when driving out). Out of the way of the sign and of the lines the rover
 * takes to the mouth, and on level ground.
 */
const PENNANTS: Partial<Record<string, readonly (readonly [number, number])[]>> = {
  canyon: [
    [1.6, 5.4],
    [1.6, -5.4],
  ],
  mesa: [
    [4.2, 5.4],
    [1.6, -5.4],
  ],
  // One only: a rover that comes straight from the spawn and does not turn with the road
  // leaves it on the left, where the other would stand.
  dunes: [[3.0, 5.4]],
};

/** A sign and its pennants for every road out. */
export function sculptRoadMouths(site: Site): void {
  for (const mouth of MOUTHS) {
    sculptRoadSign(site, mouth);
    // The pennants fly out along the road: their +X is the road's direction.
    const heading = Math.atan2(-mouth.dir[1], mouth.dir[0]);
    for (const [along, across] of PENNANTS[mouth.zone.id] ?? []) {
      const at = besideMouth(mouth, along, across);
      sculptPennant(site, at.x, at.z, heading, mouth.zone.color);
    }
  }
}

/* -------------------------------------------------------------------- paint */

/** The ring round the spawn, an arrow for each road, a band across each road mouth, and the way home. */
export function paintWayfinding(site: Site): void {
  const { paint, atlas, words } = site;
  paint.push({ p: [SPAWN.x, 0, SPAWN.z] });
  paint.arc(2.62, 2.8, 0, TAU, KIT.white, PAINT_Y, 7.5);
  for (let i = 0; i < 12; i++) {
    const bearing = (i * TAU) / 12;
    const major = i % 3 === 0;
    paint.stripe(0, 0, Math.sin(bearing), -Math.cos(bearing), major ? 2.2 : 2.36, major ? 0.56 : 0.26, major ? 0.14 : 0.09, KIT.dark, PAINT_Y);
  }
  paint.pop();

  for (const mouth of MOUTHS) {
    // From the spawn: straight at the road mouth, except north, where the pad lies between.
    let dx = mouth.x - SPAWN.x;
    let dz = mouth.z - SPAWN.z;
    if (mouth.zone.id === 'canyon') dx = 0;
    const span = Math.hypot(dx, dz) || 1;
    dx /= span;
    dz /= span;
    const rx = -dz;
    const rz = dx;
    const on = (along: number, across: number): [number, number] => [SPAWN.x + dx * along + rx * across, SPAWN.z + dz * along + rz * across];
    // A chevron arrowhead, then the word, stretched the way road markings are.
    const tip = 5.5;
    const back = 3.9;
    for (const side of [-1, 1]) {
      paint.flat([on(tip, 0), on(back + 0.2, side * 1.15), on(back - 0.5, side * 1.15), on(tip - 0.86, 0)], mouth.zone.color, PAINT_OVER);
    }
    // No word to the north: it would lie on the lane, upside down to everyone the lift lets out.
    if (mouth.zone.id !== 'canyon') {
      const word = atlas.add(mouth.zone.subtitle.trim().toUpperCase(), TEXT.display);
      const height = Math.min(boxForCap(0.44), 3.3 / word.aspect);
      const [wx, wz] = on(7.5, 0);
      words.add(word, { at: [wx, PAINT_OVER, wz], right: [rx, 0, rz], up: [dx, 0, dz], height, stretch: 2.1, color: KIT.dark });
    }

    // Across the road mouth: a band in the place's colour, and its name for those driving out.
    const blocks = 10;
    const width = 6.6;
    for (let i = 0; i < blocks; i++) {
      paint.stripe(mouth.x, mouth.z, mouth.dir[0], mouth.dir[1], -0.9, 0.56, width / blocks, i % 2 === 0 ? mouth.zone.color : KIT.dark, PAINT_OVER, -width / 2 + (i + 0.5) * (width / blocks));
    }
    const name = atlas.add(mouth.zone.name.trim().toUpperCase(), TEXT.display);
    const nameHeight = Math.min(boxForCap(0.4), 4.6 / name.aspect);
    words.add(name, {
      at: [mouth.x - mouth.dir[0] * 3.3, PAINT_OVER, mouth.z - mouth.dir[1] * 3.3],
      right: [mouth.right[0], 0, mouth.right[1]],
      up: [mouth.dir[0], 0, mouth.dir[1]],
      height: nameHeight,
      stretch: 2.1,
      color: KIT.dark,
    });
  }

  if (ARRIVAL) {
    // Where the canyon run comes in: the base's own band, and its name for those arriving.
    const inX = -ARRIVAL.dir[0];
    const inZ = -ARRIVAL.dir[1];
    const blocks = 10;
    const width = 6.6;
    for (let i = 0; i < blocks; i++) {
      paint.stripe(ARRIVAL.x, ARRIVAL.z, inX, inZ, 0.9, 0.56, width / blocks, i % 2 === 0 ? BASE.color : KIT.white, PAINT_OVER, -width / 2 + (i + 0.5) * (width / blocks));
    }
    const name = atlas.add(BASE.name.trim().toUpperCase(), TEXT.display);
    words.add(name, {
      at: [ARRIVAL.x + inX * 3.6, PAINT_OVER, ARRIVAL.z + inZ * 3.6],
      right: [-inZ, 0, inX],
      up: [inX, 0, inZ],
      height: Math.min(boxForCap(0.4), 4.8 / name.aspect),
      stretch: 2.1,
      color: KIT.dark,
    });
    // Past the name, three chevrons that bear right of the road's line, across the open plaza
    // towards the Dune Sea mouth. Straight on from the left of this road is the ship's
    // south-west leg, and a run that ends here ends flat out: this is the way through.
    const bear = 0.175;
    const wayX = inX * Math.cos(bear) - inZ * Math.sin(bear);
    const wayZ = inZ * Math.cos(bear) + inX * Math.sin(bear);
    const gateX = ARRIVAL.x;
    const gateZ = ARRIVAL.z;
    for (const along of [8, 12, 16]) {
      const at = (ahead: number, across: number): [number, number] => [gateX + wayX * (along + ahead) - wayZ * across, gateZ + wayZ * (along + ahead) + wayX * across];
      for (const side of [-1, 1]) {
        paint.flat([at(1.6, 0), at(0.2, side * 1.15), at(-0.5, side * 1.15), at(0.74, 0)], KIT.white, PAINT_OVER);
      }
    }
  }

  // At the way-home pad: the words and an arrow, pointing at the foot of the lift.
  const pad = spot(SPOTS.homePad.east, SPOTS.homePad.south);
  let hx = PAD.x - pad.x;
  let hz = PAD.z + 7 - pad.z;
  const reach = Math.hypot(hx, hz) || 1;
  hx /= reach;
  hz /= reach;
  const home = atlas.add('WAY HOME', TEXT.display);
  words.add(home, {
    at: [pad.x + hx * 3.1, PAINT_OVER, pad.z + hz * 3.1],
    right: [-hz, 0, hx],
    up: [hx, 0, hz],
    height: Math.min(boxForCap(0.3), 2.5 / home.aspect),
    stretch: 1.8,
    color: KIT.dark,
  });
  const at = (along: number, across: number): [number, number] => [pad.x + hx * along - hz * across, pad.z + hz * along + hx * across];
  for (const side of [-1, 1]) {
    paint.flat([at(5.0, 0), at(4.25, side * 0.7), at(3.85, side * 0.7), at(4.5, 0)], BASE.color, PAINT_OVER);
  }
}

/**
 * Printed keepsakes. Both a postcard and the journal use the game's own planet drawings
 * and the photos kept by this visitor. Draw only on demand, outside the render loop.
 * The world behind photo mode is already drawn so a save needs no renderer or network.
 */
import { FONTS, WORLDS, type WorldId } from '../config';
import { h } from './dom';
import { planetSvg } from './planet';

/** An object URL is let go this long after the download was started: the browser reads it after the click returns. */
const REVOKE_MS = 10000;

export const encode = (picture: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    picture.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))), 'image/png');
  });

/** Hand a file to the browser as a download. */
export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = h('a', { attrs: { href: url, download: name, hidden: true } });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
}

/**
 * Offer a file to the share sheet. 'unavailable' where the browser cannot share files, or
 * refused this time (the tap that asked for it is too long ago): the caller downloads instead.
 */
export async function share(file: File, title: string): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const data: ShareData = { files: [file], title };
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || !navigator.canShare(data)) return 'unavailable';
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    // The visitor closed the sheet: that is an answer, not a failure.
    return err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}

export interface JournalEntry {
  world: WorldId;
  visited: number;
  played: number;
  total: number;
  photo?: { src: string; taken: number; place: string };
  mission?: string;
}

export const day = (at: number): string =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const INK = '#12182a';
const PAPER = '#fff4db';
const two = (n: number): string => String(n).padStart(2, '0');

function sheet(width: number, height: number, color: string): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('No printing canvas');
  g.fillStyle = color;
  g.fillRect(0, 0, width, height);
  return g;
}

async function image(url: string): Promise<HTMLImageElement> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return picture;
}

/** Give the rings their own space when rasterising the map's inline glyph. */
function globe(world: WorldId): Promise<HTMLImageElement> {
  const glyph = WORLDS[world].words.glyph;
  const radius = Math.max(1.1, glyph.ring?.outer ?? 0);
  const svg = planetSvg(glyph).replace(/^<svg [^>]*>/,
    `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" viewBox="${-radius} ${-radius} ${radius * 2} ${radius * 2}">`);
  return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
}

/** Full frame even in portrait. A perforated stamp and three cancellation lines mark the corner. */
export async function postcard(entry: JournalEntry, site: string): Promise<HTMLCanvasElement> {
  const world = WORLDS[entry.world];
  const photo = entry.photo;
  if (!photo) throw new Error('No photo');
  const [picture, planet] = await Promise.all([image(photo.src), globe(entry.world)]);
  const scale = 1216 / Math.max(picture.width, picture.height);
  const w = Math.round(picture.width * scale);
  const h = Math.round(picture.height * scale);
  const width = Math.max(768, w + 64);
  const g = sheet(width, h + 232, PAPER);
  g.fillStyle = INK;
  g.fillRect(32, 32, width - 64, h);
  g.drawImage(picture, (width - w) / 2, 32, w, h);
  g.fillStyle = world.words.accent;
  g.fillRect(32, h + 32, width - 64, 9);
  g.fillStyle = INK;
  g.font = `600 21px ${FONTS.mono}`;
  g.fillText(`${site.toUpperCase()}   /   GREETINGS FROM`, 38, h + 88, width - 314);
  g.font = `700 62px ${FONTS.display}`;
  g.fillText(world.name, 35, h + 153, width - 314);
  g.font = `500 23px ${FONTS.mono}`;
  g.fillText(`${photo.place}    ·    ${day(photo.taken)}`, 38, h + 195, width - 272);

  g.translate(width - 117, h + 130);
  g.rotate(-0.11);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.setLineDash([6, 5]);
  g.strokeRect(-67, -76, 134, 152);
  g.setLineDash([]);
  g.fillRect(-60, -69, 120, 138);
  g.drawImage(planet, -49, -60, 98, 98);
  g.fillStyle = PAPER;
  g.font = `600 15px ${FONTS.mono}`;
  g.textAlign = 'center';
  g.fillText('POSTAGE', 0, 55);
  g.strokeStyle = '#ca563c';
  for (let i = 0; i < 3; i++) {
    const y = 10 * i - 23;
    g.beginPath();
    g.moveTo(-161, y);
    g.bezierCurveTo(-130, y + 20, -80, y - 26, -47, y);
    g.stroke();
  }
  return g.canvas;
}

/** A single contact sheet, two stops per line. A world without a photo uses its own glyph. */
export async function journal(entries: JournalEntry[], site: string): Promise<HTMLCanvasElement> {
  const height = 252 + Math.ceil(entries.length / 2) * 268;
  const g = sheet(1440, height, INK);
  g.fillStyle = PAPER;
  g.font = `700 68px ${FONTS.display}`;
  g.fillText('Travel journal', 52, 108);
  g.font = `500 23px ${FONTS.mono}`;
  g.fillText(`${site.toUpperCase()}   /   ${day(Date.now())}`, 56, 154, 740);
  g.textAlign = 'right';
  const photos = entries.filter((e) => e.photo).length;
  g.fillText(`WORLDS  ${two(entries.length)}    PHOTOS  ${two(photos)}`, 1384, 106);
  g.textAlign = 'left';
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const world = WORLDS[entry.world];
    const accent = world.words.accent;
    const photo = entry.photo;
    const art = photo ? await image(photo.src).catch(() => globe(entry.world)) : await globe(entry.world);
    g.save();
    g.translate(56 + 676 * (i % 2), 204 + Math.floor(i / 2) * 268);
    g.fillStyle = '#202a41';
    g.fillRect(0, 0, 652, 244);
    g.fillStyle = accent;
    g.fillRect(0, 0, 652, 5);
    g.fillStyle = INK;
    g.fillRect(18, 22, 230, 204);
    const scale = photo ? Math.max(230 / art.width, 204 / art.height) : 160 / art.width;
    g.save();
    g.beginPath();
    g.rect(18, 22, 230, 204);
    g.clip();
    g.translate(133, 124);
    g.scale(scale, scale);
    g.drawImage(art, -art.width / 2, -art.height / 2);
    g.restore();
    g.fillStyle = accent;
    g.font = `600 21px ${FONTS.mono}`;
    g.fillText(`${two(i + 1)}  /  ${day(entry.visited)}`, 276, 54, 350);
    g.fillStyle = PAPER;
    g.font = `700 42px ${FONTS.display}`;
    g.fillText(world.name, 274, 109, 352);
    g.font = `500 23px ${FONTS.display}`;
    g.fillText(photo?.place ?? 'Passport stamp', 276, 150, 350);
    g.fillStyle = '#bfd0ea';
    g.font = `500 17px ${FONTS.mono}`;
    g.fillText(`Activities ${entry.played}/${entry.total}` + (entry.mission ? '  ·  Mission ✓' : ''), 276, 205, 350);
    g.restore();
  }
  return g.canvas;
}

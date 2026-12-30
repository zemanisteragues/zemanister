/**
 * Travel journal. Passport stamps and activity records stay in their original stores.
 * The album keeps one small, explicitly chosen picture per world. The full resolution
 * Save button and debug captures never change it. One entry per world means opening
 * the lens need only read that world's slot. A full store leaves the new shot in memory.
 *
 * Photo missions start at the tripod on Mercury. The game is paused in photo mode, so
 * resolve the stand once on opening. Only its projected position changes as the camera
 * moves. The three subjects stand on the flat part of their own landing areas.
 */
import { Vector3 } from 'three';
import { WORLD_IDS, isZoneId, zoneById } from '../config';
import type { GameContext, System, WorldId, ZoneId } from '../types';
import { h } from './dom';
import { openTool, registerTool } from './tools';

export const MISSIONS = [
  { world: 'mercury', subject: 'camera', title: 'Tripod camera', height: 2.52 },
  { world: 'mars', subject: 'guitar', title: 'Guitar', height: 1.41 },
  { world: 'pluto', subject: 'lantern', title: 'Walking lantern', height: 1.02 },
] as const;
export const STORE = 'zemanister.album.v1';
const MAX_CHARS = 115_000;
type Photo = { src: string; taken: number; zone: ZoneId | null };
export interface Album {
  started: boolean;
  done: Set<WorldId>;
  photos: Map<WorldId, Photo | null>;
  temporary: Set<string>;
}

const books = new WeakMap<GameContext, Album>();

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function write(album: Album, key: string, data: unknown): void {
  try {
    if (data === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
    album.temporary.delete(key);
  } catch {
    album.temporary.add(key);
  }
}

export function photoOf(album: Album, world: WorldId): Photo | null {
  if (!album.photos.has(world)) {
    const item = read(`${STORE}.${world}`);
    const valid = typeof item?.src === 'string' && item.src.length <= MAX_CHARS &&
      /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(item.src) && typeof item.taken === 'number' &&
      Number.isFinite(new Date(item.taken).getTime()) && (item.zone === null || (isZoneId(item.zone) && zoneById(item.zone).world === world));
    album.photos.set(world, valid ? item as Photo : null);
  }
  return album.photos.get(world) ?? null;
}

/** Keep the encoded budget bounded even for a very busy sky on a high density screen. */
function shrink(picture: HTMLCanvasElement, strip: number): string {
  const canvas = h('canvas');
  const g = canvas.getContext('2d');
  if (!g) throw new Error('No album canvas');
  const width = picture.width, height = picture.height - strip;
  for (let edge = 1080; edge >= 230; edge = Math.floor(edge * 0.78)) {
    const scale = Math.min(1, edge / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    g.drawImage(picture, 0, 0, width, height, 0, 0, canvas.width, canvas.height);
    const src = canvas.toDataURL('image/jpeg', 0.82);
    if (src.length <= MAX_CHARS && src.startsWith('data:image/jpeg;')) return src;
  }
  throw new Error('Photo too large for this album');
}

/** A subject must be close to the rover and inside the frame, in front of the lens. */
export function albumLens(ctx: GameContext, note: HTMLElement) {
  const album = books.get(ctx);
  if (!album) return null;
  const world = ctx.worlds.current.id;
  const mission = album.started && !ctx.flight?.busy && !album.done.has(world) ? MISSIONS.find((m) => m.world === world) : null;
  const item = mission && ctx.interactions.all.find((i) => i.id === `${world}:exhibit:${mission.subject}`);
  const target = mission && item && item.position.distanceToSquared(ctx.rover.position) <= 12 * 12
    ? item.position.clone().add(new Vector3(0, mission.height, 0)) : null;
  const screen = new Vector3();
  const near = mission ? `${mission.title} in frame · Keep to complete` : '';
  const far = mission ? (target ? `Frame the ${mission.title.toLowerCase()}` : `Park within 12 m of the ${mission.title.toLowerCase()}`) : '';
  let framed: boolean | null = null;
  function update() {
    if (!mission) return;
    if (target) screen.copy(target).project(ctx.camera);
    const hit = !!target && screen.z >= -1 && screen.z < 1 && Math.abs(screen.x) < 0.88 && Math.abs(screen.y) < 0.88;
    if (hit === framed) return;
    framed = hit;
    note.hidden = false;
    note.classList.toggle('is-framed', hit);
    note.textContent = hit ? near : far;
  }
  return {
    replace: !!photoOf(album, world),
    update,
    keep(picture: HTMLCanvasElement, strip: number, close: () => void) {
      update();
      const zone = ctx.state.zone;
      const photo = { src: shrink(picture, strip), taken: Date.now(), zone: zone && zoneById(zone).world === world ? zone : null };
      album.photos.set(world, photo);
      write(album, `${STORE}.${world}`, photo);
      if (framed) {
        album.done.add(world);
        write(album, STORE, [...album.done]);
      }
      close();
      openTool(ctx, 'album', framed ? 'complete' : 'kept');
    },
  };
}

export function createAlbum(ctx: GameContext) {
  const saved = read(STORE);
  const album: Album = {
    started: Array.isArray(saved),
    done: new Set(MISSIONS.filter((m) => Array.isArray(saved) && saved.includes(m.world)).map((m) => m.world)),
    photos: new Map(), temporary: new Set(),
  };
  books.set(ctx, album);
  const debug = {
    get started() { return album.started; },
    get completed() { return [...album.done]; },
    get photos() { return WORLD_IDS.filter((id) => !!photoOf(album, id)); },
    get temporary() { return album.temporary.size > 0; },
    postcards: 0, journals: 0,
  };

  const remove = registerTool(ctx, {
    id: 'album', kicker: 'Photography', title: 'Travel journal',
    description: 'Collect photos, make postcards and download your journey.',
    mount(body, options) {
      // A pad can reach the same offer by opening the journal from Tools at the tripod.
      const starting = !album.started && !ctx.flight?.busy &&
        (options.detail === 'camera' || ctx.interactions.focused?.id === 'mercury:exhibit:camera');
      if (starting) {
        album.started = true;
        write(album, STORE, []);
      }
      return options.load(import('./albumPanel'), ({ mountAlbum }) => mountAlbum(ctx, body, options, album, debug, starting));
    },
  });
  return {
    debug,
    dispose() {
      books.delete(ctx);
      remove();
    },
  } satisfies System & { debug: typeof debug };
}

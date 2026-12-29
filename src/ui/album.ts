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
import { WORLD_IDS, WORLDS, isZoneId, zoneById } from '../config';
import { passport } from '../core/passport';
import type { GameContext, System, WorldId, ZoneId } from '../types';
import { day, download, encode, journal, postcard, share, type JournalEntry } from './albumPrint';
import { h } from './dom';
import { planetSvg } from './planet';
import { openTool, registerTool } from './tools';
import { worldScore } from './zone-info';
import './album.css';

const MISSIONS = [
  { world: 'mercury', subject: 'camera', title: 'Tripod camera', height: 2.52 },
  { world: 'mars', subject: 'guitar', title: 'Guitar', height: 1.41 },
  { world: 'pluto', subject: 'lantern', title: 'Walking lantern', height: 1.02 },
] as const;
const STORE = 'zemanister.album.v1';
const MAX_CHARS = 115_000;
type Photo = { src: string; taken: number; zone: ZoneId | null };
interface Album {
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

function quantity(n: number, singular: string): string {
  return `${n} ${singular}${n === 1 ? '' : 's'}`;
}

function write(album: Album, key: string, data: unknown): void {
  try {
    if (data === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
    album.temporary.delete(key);
  } catch {
    album.temporary.add(key);
  }
}

function photoOf(album: Album, world: WorldId): Photo | null {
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

function entries(ctx: GameContext, album: Album): JournalEntry[] {
  const stops: JournalEntry[] = [];
  for (const world of WORLD_IDS) {
    const photo = photoOf(album, world);
    const visited = passport.earned(world) ?? photo?.taken;
    if (visited == null) continue;
    const { played, total } = worldScore(WORLDS[world], ctx.activities);
    stops.push({
      world, visited, played, total,
      mission: album.done.has(world) ? MISSIONS.find((m) => m.world === world)?.title : undefined,
      photo: photo ? { src: photo.src, taken: photo.taken, place: photo.zone ? zoneById(photo.zone).name : 'On the road' } : undefined,
    });
  }
  return stops.sort((a, b) => a.visited - b.visited);
}

function button(label: string, kind: string, run: () => void, primary = false) {
  const el = h('button', { class: `btn btn-small btn-${primary ? 'primary' : 'ghost'} album-${kind}`, text: label, attrs: { type: 'button' } });
  el.onclick = run;
  return el;
}

export function createAlbum(ctx: GameContext) {
  const saved = read(STORE);
  const album: Album = {
    started: Array.isArray(saved),
    done: new Set(MISSIONS.filter((m) => Array.isArray(saved) && saved.includes(m.world)).map((m) => m.world)),
    photos: new Map(), temporary: new Set(),
  };
  books.set(ctx, album);
  const site = ctx.content.site.worldName;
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
      let active = true;
      let generation = 0;
      const here = ctx.worlds.current.id;
      const status = h('p', { class: 'album-feedback', attrs: { role: 'status' } });
      function say(text: string) { if (active) status.textContent = text; }

      function render(focus?: WorldId) {
        const version = ++generation;
        const stops = entries(ctx, album);
        const count = stops.filter((s) => s.photo).length;
        const head = h('div', 'album-actions');
        const camera = button('Take photo', 'camera', options.photo, true);
        camera.dataset.autofocus = '';
        const exportButton = button('Download journal', 'download', async () => {
          exportButton.disabled = true;
          try {
            const png = await encode(await journal(stops, site));
            if (!active || generation !== version) return;
            download(png, 'zemanister-journal.png');
            debug.journals++;
            say('Travel journal saved as a PNG.');
          } catch { say('Could not make the journal. Try again.'); }
          finally { exportButton.disabled = false; }
        });
        exportButton.disabled = stops.length === 0;
        head.append(camera, exportButton);

        const complete = album.done.size === MISSIONS.length;
        const missions = h('section', 'album-missions', h('h3', {
          text: complete ? 'Photo missions complete' : `Photo missions  ·  ${album.done.size} / ${MISSIONS.length}`,
        }), h('p', { text: complete
          ? 'You photographed all three landmarks. Retake any shot without losing your progress.'
          : album.started
            ? 'Park within 12 m of each subject, frame it in photo mode and keep the shot.'
            : 'Start at the tripod camera by the chapter boards on Mercury. Choose Photo missions when you reach it.' }));
        const tasks = h('div', 'album-tasks');
        for (const m of MISSIONS) {
          if (!album.started && m.world !== 'mercury') continue;
          const world = WORLDS[m.world];
          const task = h('div', 'album-task',
            h('span', { html: planetSvg(world.words.glyph), attrs: { 'aria-hidden': true } }),
            h('div', null, h('strong', { text: m.title }), h('small', { text: `${world.name} · ${zoneById(world.port).name}` })));
          const canTravel = ctx.worlds.canQuickTravel(m.world) && !ctx.flight?.busy;
          if (album.done.has(m.world)) task.append(h('strong', { class: 'album-done', text: '✓ Taken' }));
          else if (here !== m.world && canTravel) {
            task.append(button(`Visit ${world.name}`, 'trip', () => ctx.events.emit('ui:travel', { id: world.port })));
          } else if (here !== m.world) task.append(h('small', { text: 'Reach by flight' }));
          else task.append(h('strong', { text: 'Here' }));
          tasks.append(task);
        }
        missions.append(tasks);

        const gallery = h('div', 'album-route');
        const selected = h('section', { class: 'album-preview', attrs: { hidden: true } });
        const shotButtons = new Map<WorldId, HTMLButtonElement>();
        let current: JournalEntry | undefined;
        async function show(entry: JournalEntry) {
          if (!entry.photo) return;
          current = entry;
          for (const [id, tile] of shotButtons) tile.setAttribute('aria-pressed', String(id === entry.world));
          selected.hidden = false;
          const caption = `${WORLDS[entry.world].name} · ${entry.photo.place} · ${day(entry.photo.taken)}`;
          selected.replaceChildren(h('p', { text: 'Preparing postcard…' }));
          try {
            const art = await postcard(entry, site);
            const png = await encode(art);
            if (!active || version !== generation || current !== entry) return;
            art.setAttribute('role', 'img');
            art.setAttribute('aria-label', caption);
            const name = `zemanister-${entry.world}-postcard.png`;
            const save = button('Save postcard', 'postcard', () => {
              download(png, name);
              debug.postcards++;
              say('Postcard saved as a PNG.');
            }, true);
            const actions = h('div', 'album-actions', save);
            if (typeof navigator.canShare === 'function' && typeof navigator.share === 'function') {
              const file = new File([png], name, { type: 'image/png' });
              if (navigator.canShare({ files: [file] })) {
                actions.append(button('Share', 'share', async () => {
                  const result = await share(file, caption);
                  if (result === 'shared') say('Postcard shared.');
                  if (result === 'unavailable') say('Use Save postcard to share the file.');
                }));
              }
            }
            selected.replaceChildren(art, actions);
          } catch {
            if (!active || version !== generation || current !== entry) return;
            selected.replaceChildren(h('p', { text: 'Photo unavailable. Take another to replace it.' }));
          }
          let armed = false;
          const discard = button('Remove', 'remove', () => {
            if (!armed) {
              armed = true;
              discard.textContent = 'Confirm removal';
              return;
            }
            album.photos.set(entry.world, null);
            write(album, `${STORE}.${entry.world}`, null);
            say('Photo removed. Your passport stamps and mission progress are safe.');
            render();
            body.querySelector<HTMLButtonElement>('.album-camera')?.focus();
          });
          (selected.querySelector('.album-actions') ?? selected).append(discard);
        }

        for (const entry of stops) {
          const world = WORLDS[entry.world];
          const card = h('div', 'album-stop');
          const image = entry.photo ? h('img', { attrs: { src: entry.photo.src, alt: '' } }) :
            h('span', { class: 'album-planet', html: planetSvg(world.words.glyph), attrs: { 'aria-hidden': true } });
          card.style.setProperty('--stop', world.words.accent);
          const description = h('div', 'album-meta', h('strong', { text: world.name }),
            h('small', { text: day(entry.visited) }),
            h('small', { text: `Activities · ${entry.played}/${entry.total}` }));
          if (entry.photo) {
            const tile = h('button', { attrs: { type: 'button', 'aria-label': `Postcard from ${world.name}`, 'aria-pressed': false } }, image, description);
            tile.onclick = () => {
              void show(entry);
              selected.scrollIntoView({ block: 'nearest' });
              say(`Selected photo from ${world.name}.`);
            };
            card.append(tile);
            shotButtons.set(entry.world, tile);
          } else card.append(h('div', null, image, description));
          gallery.append(card);
        }

        const local = h('p', { class: 'album-note', text: debug.temporary
          ? 'Storage is full or unavailable. Some changes only last for this visit.'
          : 'Keep one photo per world in this browser. Select a thumbnail for a postcard. Use Save in photo mode for the full-size original.' });
        const route = h('section', 'album-log', h('h3', { text: `Journey  ·  ${quantity(stops.length, 'world')}  /  ${quantity(count, 'photo')}` }), gallery);
        if (!stops.length) route.append(h('p', { class: 'album-note', text: 'Earn a passport stamp or keep a photo to start your journal.' }));
        body.replaceChildren(h('div', 'album', head, local, status, selected, missions, route));
        const first = stops.find((stop) => stop.world === (focus ?? here) && stop.photo) ?? stops.find((stop) => stop.photo);
        if (first) void show(first);
      }

      render(here);
      if (options.detail === 'complete') say(`Photo kept. ${album.done.size} of ${MISSIONS.length} missions complete.`);
      else if (options.detail === 'kept') say('Photo kept in album.');
      else if (starting) say('Photo missions started on Mercury.');
      if (status.textContent) options.announce(status.textContent);
      return () => { active = false; };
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

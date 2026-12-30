import { WORLD_IDS, WORLDS, zoneById } from '../config';
import { passport } from '../core/passport';
import type { GameContext, WorldId } from '../types';
import { MISSIONS, STORE, photoOf, write, type Album, type createAlbum } from './album';
import { day, journal, postcard, type JournalEntry } from './albumPrint';
import { h } from './dom';
import { download, encode, share } from './photoFiles';
import { planetSvg } from './planet';
import type { ToolOptions } from './tools';
import { worldScore } from './zone-info';
import './album.css';

function quantity(n: number, singular: string): string {
  return `${n} ${singular}${n === 1 ? '' : 's'}`;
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

export function mountAlbum(
  ctx: GameContext,
  body: HTMLElement,
  options: ToolOptions,
  album: Album,
  debug: ReturnType<typeof createAlbum>['debug'],
  starting: boolean,
) {
  const site = ctx.content.site.worldName;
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
}

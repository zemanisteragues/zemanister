/** The expedition tools and their lifecycle. A berth opens only once its geometry,
 * programs and controls are ready. Leaving the panel cancels an outstanding launch.
 */
import type { GameContext, System } from '../types';
import { h } from '../ui/dom';
import { ringNear } from '../contract/ring';
import { registerTool, openTool, type ToolOptions } from '../ui/tools';
import { createPilots } from './pilots';
import { KEY, MISSIONS, ORE, MODULES, readLedger, type Mission } from './log';
import type { makeRoom } from './room';
import type { createStudio } from './studio';
import './style.css';

type Room = Awaited<ReturnType<typeof makeRoom>>;
type Archive = ReturnType<typeof createStudio>;
const GEAR = {
  suit: ['Spacewalk', 'Leave the rover and explore on foot. Hold Hop for the jets.'],
  drone: ['Scout drone', 'Survey nearby ground. Hold Hop to rise and Brake to sink.'],
  hover: ['Hover jets', 'Float over field terrain. Hop climbs and Boost descends. Choose Land to touch down automatically.'],
  scanner: ['Surface scanner', 'Read the surface under the rover and the nearest point of interest.'],
  grapple: ['Magnetic grapple', 'Fire ahead to pull the rover toward a surface. Brake releases.'],
} as const;
const UPGRADES = ['Extended boost', 'All-terrain tires', 'Hull and winch'];
const rooms = Object.keys(MISSIONS) as Mission[];

function button(label: string, action: string, fn: () => void, description?: string) {
  const el = h('button', {
    class: description ? 'brief-card' : 'btn btn-ghost',
    attrs: { type: 'button', 'data-field': action },
  });
  if (description) el.append(h('strong', { text: label }), h('small', { text: description }));
  else el.textContent = label;
  el.onclick = fn;
  return el;
}

export function createExpedition(ctx: GameContext) {
  const { events, rover } = ctx;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* private storage */
  }
  const log = readLedger(raw);
  const pilots = createPilots(ctx);
  let room: Room | null = null;
  let archive: Archive | undefined;
  let fetching: Promise<Archive> | undefined;
  let generation = 0;
  let disposed = false;
  let gpu = ctx.params.get('gpu') === '1';
  let crossing = 0;
  let hovering = false,
    landing = false,
    scanning = false,
    ping = 0,
    scanResult = '';
  function scan() {
    const { x, z } = rover.position;
    const { zones } = ctx.worlds.current;
    let nearest = Infinity,
      name = '';
    for (const zone of zones) {
      const d = Math.hypot(x - zone.center[0], z - ringNear(zone.center[1], z));
      if (d < nearest) {
        nearest = d;
        name = zone.name;
      }
    }
    const terrain = ctx.terrain.surfaceAt(x, z);
    return terrain + ' · ' + ORE[ctx.worlds.current.id] + (name ? ' · ' + name + ' ' + Math.round(nearest) + ' m' : '');
  }
  function disarm() {
    if (hovering && rover.weightless) rover.setWeightless(null);
    scanning = hovering = landing = false;
  }
  const stack = document.querySelector<HTMLElement>('#ui .hud-stack')!;
  const hud = stack.closest<HTMLElement>('.hud')!;
  const title = h('strong');
  const instruction = h('span');
  function inspect() {
    if (room?.exhibit && !ctx.state.inputLocked && !ctx.state.paused) openTool(ctx, 'archive', room.exhibit);
  }
  const inspectButton = button('Inspect', 'inspect', inspect);
  inspectButton.hidden = true;
  const back = button('Return', 'exit', () => command('return'));
  const banner = h('div', 'field-banner', h('div', null, title, instruction), inspectButton, back);
  const assist = h('span', { class: 'sr-only', attrs: { 'aria-live': 'polite', 'aria-atomic': true } });
  banner.append(assist);
  banner.hidden = true;
  stack.prepend(banner);
  let last = '',
    lastMode = '',
    noteTime = 0,
    lastAnnounced = '';
  function status(dt: number) {
    if (scanning && (ping -= dt) <= 0) {
      scanResult = scan();
      ping = 0.45;
    }
    const text =
      room?.status ??
      (scanning
        ? scanResult
        : landing
          ? 'Landing automatically…'
          : hovering
            ? 'Hop to rise · Boost to descend'
            : pilots.status);
    const mode =
      room?.title ??
      (scanning
        ? 'Surface scanner'
        : hovering
          ? 'Hover jets'
          : pilots.active
            ? pilots.debug.mode === 'suit'
              ? 'Spacewalk'
              : 'Scout drone'
            : 'Magnetic grapple');
    if (text !== last || mode !== lastMode) {
      banner.hidden = !text;
      inspectButton.hidden = !room?.exhibit;
      hud.classList.toggle('field-out', !!room || pilots.active);
      hud.classList.toggle('field-inside', !!room);
      title.textContent = mode;
      instruction.textContent = text;
      back.textContent = room || pilots.active ? 'Return' : scanning ? 'Close' : hovering ? 'Land' : 'Release';
      last = text;
      lastMode = mode;
    }
    noteTime -= dt;
    if (lastAnnounced !== text && noteTime <= 0) {
      assist.textContent = text;
      lastAnnounced = text;
      noteTime = 2;
    }
  }
  function leave() {
    generation++;
    disarm();
    if (room) {
      room.dispose();
      room = null;
      rover.setHeld(false, 'expedition');
      events.emit('expedition:scene');
    }
    pilots.command('return');
    status(0);
  }
  const blocked = () =>
    !!ctx.flight?.busy ||
    !!ctx.activities.current ||
    ctx.state.cinematic ||
    ctx.state.transit ||
    ctx.worlds.travelling ||
    rover.stowed ||
    rover.weightless ||
    ctx.cameraRig.scripted;
  function command(id: string) {
    if (hovering && id !== 'eclipse') {
      if (id === 'return') {
        landing = true;
        status(0);
      } else events.emit('ui:notice', { text: 'Land the rover before switching equipment.' });
      return;
    }
    if (id === 'return') {
      leave();
      return;
    }
    if (id === 'eclipse') {
      crossing = crossing ? 0 : ctx.reducedMotion ? Infinity : 50;
      events.emit('sky:eclipse', crossing ? { seconds: 50 } : { phase: 0 });
      return;
    }
    if (room || scanning) leave();
    if (id === 'hover' || id === 'scanner') {
      if (blocked() || (!pilots.active && rover.held)) {
        events.emit('ui:notice', { text: 'Finish the current activity or trip first.' });
        return;
      }
      if (id === 'hover' && ctx.worlds.current.surface !== 'field') {
        events.emit('ui:notice', { text: 'Hover jets need a world with continuous ground.' });
        return;
      }
      pilots.command('return');
      if (id === 'hover') {
        hovering = true;
        rover.setWeightless({ speed: 13, reverse: 6, climb: 4.5, response: 3.5, turn: 1.82 });
      } else {
        scanning = true;
        ping = 0;
      }
    } else pilots.command(id);
    status(0);
  }
  async function launch(id: Mission) {
    if (
      !Object.hasOwn(MISSIONS, id) ||
      (id === 'fold' && !log.open) ||
      blocked() ||
      !ctx.state.started ||
      (!room && !pilots.active && (rover.held || ctx.cameraRig.subject))
    )
      return false;
    const ticket = ++generation;
    const world = ctx.worlds.current.id;
    const { makeRoom } = await import('./room');
    if (ticket !== generation) return false;
    const next = await makeRoom(ctx, id, log, gpu, pilots.award);
    if (ticket !== generation || blocked() || ctx.worlds.current.id !== world || (!room && !pilots.active && rover.held)) {
      next.dispose();
      return false;
    }
    pilots.command('return');
    room?.dispose();
    disarm();
    room = next;
    rover.setHeld(true, 'expedition');
    noteTime = 0;
    status(0);
    events.emit('expedition:scene');
    return true;
  }

  function panel(body: HTMLElement, options: ToolOptions) {
    const d = pilots.debug;
    const wrap = h('section', 'field-brief');
    let open = true;
    const notice = h('p', {
      class: 'field-note',
      attrs: { role: 'status' },
      text: 'In zero gravity, steer sideways and use throttle to travel. Hop rises, Brake descends and Boost adds thrust.',
    });
    const heading = (s: string) => h('h3', { class: 'field-head', text: s });
    const meters = h('div', 'field-ledger');
    for (const label of [
      'Hull ' + d.health + '%',
      'Drive cores ' + log.cores,
      'Minerals ' + log.ore,
      'Station ' + MODULES.filter((_, i) => log.modules & (1 << i)).length + '/3',
    ]) {
      meters.append(h('span', { text: label }));
    }
    wrap.append(meters);
    function drive(id: string) {
      options.close();
      command(id);
    }
    if (room || pilots.active || scanning || hovering)
      wrap.append(button(hovering ? 'Land the rover' : 'Return to rover', 'return', () => drive('return')));
    if (hovering)
      wrap.append(h('p', { class: 'field-note', text: 'Land before changing equipment or launching a mission.' }));
    const kit = h('div', 'brief-grid');
    for (const [id, [name, description]] of Object.entries(GEAR)) kit.append(button(name, id, () => drive(id), description));
    wrap.append(heading('Field equipment'), kit);
    const actions = h('div', 'field-actions');
    if (d.level < 3) {
      const upgrade = button('Fit ' + UPGRADES[d.level].toLowerCase(), 'upgrade', () => drive('upgrade'));
      upgrade.disabled = d.earned <= d.level;
      actions.append(upgrade);
    }
    actions.append(
      button('Repair hull', 'repair', () => drive('repair')),
      button(crossing ? 'Clear eclipse' : 'Solar eclipse', 'eclipse', () => drive('eclipse')),
    );
    wrap.append(
      actions,
      h('p', {
        class: 'field-note',
        text:
          d.level === 3
            ? 'All three rover upgrades installed.'
            : d.earned > d.level
              ? 'Upgrade available · ' + UPGRADES[d.level]
              : 'Unlock another upgrade on a mission or explore ' + Math.ceil(50 - d.walked) + ' m outside the rover.',
      }),
    );
    const links = h('div', 'brief-grid missions');
    let pending = false;
    for (const id of rooms) {
      if (id === 'fold' && !log.open) continue;
      const [name, description] = MISSIONS[id];
      const control = button(
        name,
        id,
        async () => {
          if (pending) return;
          pending = true;
          links.setAttribute('aria-busy', 'true');
          notice.textContent = 'Preparing ' + name + '…';
          try {
            if (await launch(id)) {
              if (open) {
                options.close();
                if (gpu && !room?.webgpu) events.emit('ui:notice', { text: 'Using the standard renderer on this device.' });
              }
            } else notice.textContent = 'Finish your current trip or activity before launching.';
          } catch (err) {
            console.warn('[expedition] launch failed', err);
            notice.textContent = 'Could not open this location. Return to the rover and try again.';
          } finally {
            pending = false;
            links.removeAttribute('aria-busy');
          }
        },
        description,
      );
      links.append(control);
    }
    if (hovering) {
      for (const container of [kit, actions, links]) {
        for (const button of container.querySelectorAll('button'))
          if (button.dataset.field !== 'eclipse') button.disabled = true;
      }
    }
    wrap.append(heading('Zero-gravity missions'), notice, links);
    wrap.append(
      h('p', {
        class: 'field-note',
        text:
          'Station modules cost one core and one mineral each. ' +
          (log.samples.length
            ? 'Samples · ' + log.samples.map((id) => ORE[id]).join(' · ')
            : 'Each world has a distinct mineral.'),
      }),
    );
    if (navigator.gpu) {
      const check = h('input', { attrs: { type: 'checkbox', checked: gpu } });
      check.onchange = () => {
        gpu = check.checked;
      };
      wrap.append(h('label', 'field-engine', check, 'Use WebGPU for the next interior when available'));
    }
    body.append(wrap);
    return () => {
      open = false;
      generation++;
    };
  }
  function fetchArchive() {
    return (fetching ??= import('./studio')
      .then(({ createStudio }) => {
        if (disposed) throw new Error('Archive closed');
        return (archive = createStudio(ctx));
      })
      .catch((err) => {
        fetching = undefined;
        throw err;
      }));
  }
  function key(e: KeyboardEvent) {
    if (
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      ctx.state.inputLocked ||
      ctx.state.paused ||
      !ctx.state.started ||
      ctx.state.photo ||
      ctx.state.cinematic ||
      ctx.state.transit ||
      (e.target instanceof HTMLElement && e.target.closest('input,textarea,[contenteditable]'))
    )
      return;
    if (e.code === 'KeyF') openTool(ctx, 'expedition');
    if (e.code === 'KeyG' && !room && !pilots.active) command('grapple');
    if (e.code === 'KeyQ' && (room || pilots.active || hovering || scanning || pilots.debug.grappling)) command('return');
  }
  window.addEventListener('keydown', key);
  const lighter = () => {
    void fetchArchive().catch(() => {
      /* Opening Archive retries the lazy import. */
    });
  };
  const cleanup = [
    events.on('start', lighter),
    events.on('action:interact', inspect),
    events.on('world:change', leave),
    events.on('rover:teleport', leave),
    events.on('rover:respawn', leave),
    events.on('flight:trip', (e) => {
      if (e.active) leave();
    }),
    registerTool(ctx, {
      id: 'expedition',
      title: 'Expeditions',
      kicker: 'Field operations',
      description: 'Spacewalk, pilot a drone and recover parts for your station.',
      mount: panel,
    }),
    registerTool(ctx, {
      id: 'archive',
      title: 'Archive',
      kicker: 'Mission control',
      description: 'Replay highlights, save a film and explore the work behind the worlds.',
      mount(body, options) {
        let present = true,
          clear: (() => void) | undefined;
        const loading = h('p', { text: 'Opening archive…', attrs: { role: 'status' } });
        body.append(loading);
        void fetchArchive()
          .then((studio) => {
            if (!present) return;
            loading.remove();
            clear = studio.mount(body, options.close, options.detail);
          })
          .catch(() => {
            loading.textContent = 'Archive unavailable. Open again to retry.';
          });
        return () => {
          present = false;
          clear?.();
        };
      },
    }),
  ];
  ctx.expedition = {
    get inside() {
      return !!room;
    },
    get active() {
      return !!room || pilots.active || hovering;
    },
    get hovering() {
      return hovering;
    },
    get landing() {
      return landing;
    },
    get webgpu() {
      return !!room?.webgpu;
    },
    get canvas() {
      return room?.canvas ?? ctx.canvas;
    },
    render() {
      room?.render();
    },
  };
  return {
    debug: {
      command,
      launch,
      leave,
      log,
      pilots: pilots.debug,
      get archive() {
        return archive?.debug;
      },
      get mission() {
        return room?.id ?? null;
      },
      get scan() {
        return scanning ? scanResult : null;
      },
      get room() {
        return room?.debug;
      },
      get backend() {
        return room?.webgpu ? 'webgpu' : 'webgl';
      },
    },
    fixedUpdate(dt: number) {
      if (!room) pilots.fixedUpdate(dt);
    },
    update(dt: number, elapsed: number) {
      if (
        (hovering || scanning) &&
        (ctx.flight?.busy ||
          ctx.state.transit ||
          ctx.state.cinematic ||
          ctx.activities.current ||
          (hovering && !rover.weightless))
      )
        disarm();
      if (crossing > 0) crossing = Math.max(0, crossing - dt);
      if (room && (blocked() || !rover.held)) leave();
      if (room) room.update(dt);
      else {
        pilots.update(dt, elapsed);
      }
      archive?.update(dt);
      status(dt);
    },
    dispose() {
      disposed = true;
      leave();
      banner.remove();
      archive?.dispose();
      pilots.dispose();
      window.removeEventListener('keydown', key);
      for (const off of cleanup) off();
      ctx.expedition = undefined;
    },
  } satisfies System & { debug: object };
}

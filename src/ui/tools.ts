/**
 * One dialog for the rover's tools. Systems contribute a menu entry and build their
 * controls only while visible. Leaving for a different dialog also tears down timers,
 * pointer capture and previews. The standard modal owns pause, focus and pad input.
 */
import type { GameContext } from '../types';
import { h } from './dom';
import { ICONS, type IconName } from './icons';
import { createModal } from './modal';
import './styles/tools.css';

export interface ToolOptions {
  detail: string;
  close(): void;
  announce(text: string): void;
  photo(): void;
  /** Return this cleanup from mount so a delayed import cannot replace a different tool. */
  load<T>(pending: Promise<T>, mount: (panel: T) => void | (() => void)): () => void;
}

export interface Tool {
  id: string;
  title: string;
  kicker: string;
  description: string;
  mount(body: HTMLElement, options: ToolOptions): void | (() => void);
}

const menus = new WeakMap<GameContext, Map<string, Tool>>();
const icons: Record<string, IconName> = {
  demos: 'world',
  expedition: 'rocket',
  archive: 'camera',
  garage: 'rocket',
  album: 'camera',
  music: 'soundOn',
  weather: 'signal',
  hunt: 'travel',
  route: 'map',
};

export function registerTool(ctx: GameContext, tool: Tool): () => void {
  const entries = menus.get(ctx)!;
  if (entries.has(tool.id)) throw new Error('Repeated tool ' + tool.id);
  entries.set(tool.id, tool);
  return () => {
    entries.delete(tool.id);
  };
}

export function openTool(ctx: GameContext, id: string, detail = ''): void {
  ctx.events.emit('ui:tool', { id, detail });
}

export function createTools(ctx: GameContext, actions: Omit<ToolOptions, 'detail' | 'load'>) {
  const entries = new Map<string, Tool>();
  menus.set(ctx, entries);
  const modal = createModal({ id: 'tools', kicker: ctx.content.site.worldName, title: 'Rover tools' });
  const back = h('button', { class: 'btn btn-ghost', text: 'All tools', attrs: { type: 'button' } });
  const close = h(
    'button',
    { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Close tools' } },
    h('span', { class: 'ico', html: ICONS.close }),
  );
  modal.headAction.append(back, close);
  close.onclick = actions.close;
  let current = '';
  let cleanup: void | (() => void);
  function clear() {
    cleanup?.();
    cleanup = undefined;
    modal.body.replaceChildren();
    modal.body.scrollTop = 0;
    current = '';
  }
  function focusInitial() {
    modal.focusInitial();
    // After a rebuild the focused tile or control can be below the fold.
    const active = document.activeElement;
    if (active && modal.body.contains(active)) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const load: ToolOptions['load'] = (pending, mount) => {
    const status = h('p', { text: 'Opening…', attrs: { role: 'status' } });
    modal.body.append(status);
    let active = true;
    let dispose: void | (() => void);
    void pending.then((panel) => {
      if (!active) return;
      status.remove();
      dispose = mount(panel);
      // A visitor may already have tabbed to Back or Close during the download.
      if (document.activeElement === modal.el) focusInitial();
    }).catch((error) => {
      if (!active) return;
      status.textContent = 'Could not open this tool. Return to All tools and try again.';
      modal.body.replaceChildren(status);
      console.error('[zemanister] Could not open ' + current, error);
    });
    return () => {
      active = false;
      dispose?.();
    };
  };
  function show(id = '', detail = '', focus = '') {
    clear();
    const tool = entries.get(id);
    back.hidden = !tool;
    modal.el.dataset.active = tool?.id ?? '';
    modal.setKicker(tool?.kicker ?? ctx.content.site.worldName);
    modal.setTitle(tool?.title ?? 'Rover tools');
    if (tool) {
      current = id;
      cleanup = tool.mount(modal.body, { ...actions, detail, load });
    } else {
      const grid = h('div', 'tool-grid');
      for (const [key, entry] of entries) {
        const button = h(
          'button',
          { class: 'tool-tile', attrs: { type: 'button', 'data-tool': key } },
          h('span', { class: 'ico', html: ICONS[icons[key] ?? 'info'] }),
          h('span', null, h('strong', { text: entry.title }), h('small', { text: entry.description })),
        );
        if (focus ? key === focus : !grid.childElementCount) button.dataset.autofocus = '';
        button.onclick = () => show(key);
        grid.append(button);
      }
      modal.body.append(grid);
    }
    if (modal.open) focusInitial();
  }
  function toMenu() {
    if (!current) return false;
    show('', '', current);
    return true;
  }
  back.onclick = toMenu;
  const hide = modal.hide;
  modal.hide = () => {
    hide();
    clear();
  };
  return {
    modal,
    show,
    toMenu,
    dispose() {
      clear();
      menus.delete(ctx);
    },
  };
}

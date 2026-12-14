/**
 * Hangar Row and the tools menu share six demonstrations. Only their ids and the tool
 * registration are needed at boot. Load the drawing and control code on first use.
 * All samples are local to this game. Leaving the dialog drops its controls immediately.
 */
import type { GameContext, System } from '../types';
import { h } from './dom';
import { registerTool } from './tools';

export const DEMOS = ['dwll', 'property-matching', 'realtime-chat', 'task-manager', 'vim-config', 'zemanister'] as const;
export type DemoId = typeof DEMOS[number];
export function hasProjectDemo(id: string): id is DemoId {
  return DEMOS.some((name) => name === id);
}

export function createProjectDemos(ctx: GameContext) {
  const debug = { active: '', opened: 0 };
  let session: ReturnType<typeof import('./projects').createSession> | undefined;
  let clear: (() => void) | undefined;
  const remove = registerTool(ctx, {
    id: 'demos',
    title: 'Project demos',
    kicker: 'Hangar Row',
    description: 'Find a home, route messages, fix code or compare rover hops.',
    mount(body, options) {
      const root = h('div', { class: 'pd', text: 'Opening Hangar Row…' });
      body.append(root);
      let closed = false;
      let dispose: (() => void) | undefined;
      const teardown = () => {
        closed = true;
        dispose?.();
        root.remove();
        debug.active = '';
        clear = undefined;
      };
      clear = teardown;
      void import('./projects').then(({ createSession }) => {
        if (closed) return;
        session ??= createSession(ctx);
        dispose = session.open(root, options, (id) => {
          debug.active = id;
          debug.opened++;
        });
      }).catch((error) => {
        if (closed) return;
        root.textContent = 'The demos could not load. Close the tools and try again.';
        options.announce(root.textContent);
        console.error('[zemanister] Project demos', error);
      });
      return teardown;
    },
  });
  return {
    debug,
    dispose() {
      clear?.();
      remove();
      session = undefined;
    },
  } satisfies System & { debug: typeof debug };
}

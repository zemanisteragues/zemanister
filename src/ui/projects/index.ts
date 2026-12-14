/**
 * Each bay uses its project's title, colour and links. A visitor can change bays here
 * without moving the rover. Only the open bay has live controls. Task edits survive a
 * return to driving but are discarded with the game, and are never sent anywhere.
 */
import type { GameContext } from '../../types';
import { h } from '../dom';
import type { ToolOptions } from '../tools';
import { hasProjectDemo, type DemoId } from '../projectDemos';
import { button } from './controls';
import { city, ranking } from './homes';
import { relay } from './relay';
import { editor, taskList } from './desk';
import { hop } from './hop';
import './demos.css';

export function createSession(ctx: GameContext) {
  const renderers: Record<DemoId, (el: HTMLElement) => void | (() => void)> = {
    dwll: city,
    'property-matching': ranking,
    'realtime-chat': (el) => relay(el, ctx.reducedMotion),
    'task-manager': taskList(),
    'vim-config': editor,
    zemanister: (el) => hop(el, ctx.reducedMotion),
  };
  const bays = ctx.content.projects.filter((p) => hasProjectDemo(p.id));
  return {
    open(root: HTMLElement, options: ToolOptions, onSelect: (id: string) => void) {
      const nav = h('div', { class: 'pd-nav', attrs: { role: 'group', 'aria-label': 'Choose a project' } });
      const scene = h('section', 'pd-scene');
      const main = h('div', 'pd-main', scene);
      let cleanup: void | (() => void);
      const tabs = bays.map((project, i) => {
        const tab = button(project.title, () => select(i));
        tab.prepend(h('span', { text: String(i + 1).padStart(2, '0'), attrs: { 'aria-hidden': true } }));
        tab.dataset.project = project.id;
        tab.style.setProperty('--bay', project.accent);
        nav.append(tab);
        return tab;
      });
      function select(index: number) {
        const project = bays[index];
        if (!project || !hasProjectDemo(project.id) || scene.dataset.demo === project.id) return;
        cleanup?.();
        const id = project.id;
        tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
        scene.dataset.demo = id;
        scene.setAttribute('aria-label', project.title);
        main.style.setProperty('--bay', project.accent);
        scene.replaceChildren();
        cleanup = renderers[id](scene);
        const footer = h('div', 'pd-foot');
        for (const { label, href } of project.links) {
          footer.append(h('a', { text: label + ' ↗', attrs: { href, target: '_blank', rel: 'noopener noreferrer' } }));
        }
        footer.append(button('Read portfolio', () => {
          options.close();
          ctx.events.emit('ui:page');
        }));
        main.replaceChildren(scene, footer);
        onSelect(id);
        options.announce(project.title + '. ' + scene.querySelector('h3')?.textContent);
      }
      root.replaceChildren(nav, main);
      if (!bays.length) root.textContent = 'No projects to show.';
      else select(Math.max(0, bays.findIndex((p) => p.id === options.detail)));
      return () => cleanup?.();
    },
  };
}

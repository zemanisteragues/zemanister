/** Mission archive. Only the bounded pose buffer runs outside the tools dialog. */
import type { GameContext } from '../types';
import { h } from '../ui/dom';
import { createCapture } from './studio/capture';
import { button } from './studio/controls';
import { answer } from './studio/guide';
import { careerMuseum, missionGuide, projectLab } from './studio/portfolio';
import { replayPanel } from './studio/replay';
import { createTakes } from './studio/takes';
import './studio/archive.css';

const SECTIONS = { replay: 'Replay', projects: 'Project lab', guide: 'Mission guide', museum: 'Career museum' };
type Section = keyof typeof SECTIONS;

export function createStudio(ctx: GameContext) {
  const takes = createTakes(ctx);
  let section: Section | '' = '';
  let cleanup: (() => void) | undefined;
  let replay: ReturnType<typeof replayPanel> | undefined;
  const refresh = () => replay?.refresh();
  const capture = createCapture(ctx, refresh);
  const solved = new Set<string>();
  const ask = (query: string) => answer(ctx.content, query);
  return {
    debug: {
      get samples() {
        return takes.samples;
      },
      get highlights() {
        return Number(takes.best.count > 0);
      },
      get recording() {
        return capture.recording;
      },
      get videoBytes() {
        return capture.file?.size ?? 0;
      },
      get section() {
        return section;
      },
      get connected() {
        return solved.size;
      },
      ask,
    },
    refresh,
    update: takes.update,
    mount(panel: HTMLElement, close: () => void, detail = '') {
      cleanup?.();
      const nav = h('div', { class: 'arc-tabs', attrs: { role: 'group', 'aria-label': 'Archive sections' } });
      const body = h('div', 'arc-body');
      const root = h('div', 'arc', nav, body);
      const keys = Object.keys(SECTIONS) as Section[];
      const tabs = keys.map((key) => {
        const tab = button(SECTIONS[key], () => show(key));
        tab.dataset.archive = key;
        return tab;
      });
      tabs[0].dataset.autofocus = '';
      nav.append(...tabs);
      panel.append(root);
      function openProject(id: string) {
        show('projects', id);
        tabs[keys.indexOf('projects')].focus();
      }
      let stopGuide: (() => void) | undefined;
      function show(key: Section, selected?: string) {
        stopGuide?.();
        stopGuide = undefined;
        section = key;
        replay?.dispose();
        replay = undefined;
        body.replaceChildren();
        tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(keys[i] === key)));
        if (key === 'replay') replay = replayPanel(ctx, body, close, takes, capture);
        if (key === 'projects') projectLab(ctx, body, solved, selected);
        if (key === 'guide') stopGuide = missionGuide(ctx, body, openProject);
        if (key === 'museum') careerMuseum(ctx, body, openProject, Number(selected));
      }
      const [kind, target] = detail.split(':');
      show(kind === 'project' ? 'projects' : kind === 'museum' ? 'museum' : 'replay', target);
      cleanup = () => {
        stopGuide?.();
        replay?.dispose();
        replay = undefined;
        root.remove();
        cleanup = undefined;
        section = '';
      };
      return cleanup;
    },
    dispose() {
      cleanup?.();
      takes.dispose();
      capture.dispose();
    },
  };
}

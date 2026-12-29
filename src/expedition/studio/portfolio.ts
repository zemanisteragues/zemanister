/**
 * Interactive exhibits. The component labels below select phrases from project
 * records. If a summary changes, the exhibit falls back to its current tags.
 * Challenges and the career timeline use only what's actually in the records.
 */
import type { GameContext } from '../../types';
import type { Project } from '../../content';
import { h } from '../../ui/dom';
import { button, external } from './controls';
import { answer, selectEntry, type Answer } from './guide';

const SCHEMATICS: Record<string, string[]> = {
  dwll: ['people', 'AI', 'property'],
  zippo: ['SwiftUI', 'Rust engine', 'Git tools'],
  cheeta: ['owned functions', 'WebAssembly', 'interactive browser labs'],
  snake: ['Rust CLI', 'offline code quality scans', 'CI quality gates'],
  hive: ['vector shapes', 'keyframes', 'interactive web page'],
  goat: ['Shared request files', 'assertions', 'collection runs'],
  relay: ['capture client work', 'assign delivery', 'recorded invoices'],
  platypus: ['React web app', 'modular API', 'PostgreSQL'],
  stackwright: ['TypeScript SDK', 'dependency graph', 'cloud resources'],
};
export function nodes(project: Project) {
  const diagram = SCHEMATICS[project.id];
  const reference = [project.summary, ...project.tags].join(' ');
  return diagram?.every((s) => reference.includes(s)) ? diagram : project.tags.slice(0, 3);
}

export function projectLab(ctx: GameContext, panel: HTMLElement, solved: Set<string>, selected?: string) {
  const projects = ctx.content.projects;
  if (!projects.length) {
    panel.append('No projects on display.');
    return;
  }
  const choices = h('div', { class: 'arc-row', attrs: { role: 'group', 'aria-label': 'Choose a project' } });
  const exhibit = h('article', 'arc-card');
  const index = projects.map((p) => {
    const choice = button(p.title, () => show(p));
    choice.dataset.project = p.id;
    return choice;
  });
  function show(p: Project) {
    index.forEach((b, i) => b.setAttribute('aria-pressed', String(projects[i] === p)));
    const parts = nodes(p);
    const hide = !solved.has(p.id) && parts.length === 3;
    const flow = h('ol', { class: 'arc-flow', attrs: { 'aria-label': 'Components' } });
    const answerSlot = 1;
    const labels = parts.map((item, i) =>
      h(
        'li',
        null,
        h('span', 'arc-label', '0' + (i + 1)),
        h('strong', { text: i === answerSlot && hide ? 'Missing component' : item }),
      ),
    );
    flow.append(...labels);
    const challenge = h('div', 'arc-row');
    const response = h('p', { class: 'arc-fine', attrs: { role: 'status' } });
    const source = h('div', 'arc-body', h('p', { text: p.summary }), h('p', 'arc-fine', p.tags.join(' · ')));
    const actions = h('div', 'arc-row');
    source.hidden = hide;
    for (const link of p.links) actions.append(external(link.label, link.href));
    if (p.id === 'dwll')
      actions.append(button('Try the demo', () => ctx.events.emit('ui:tool', { id: 'demos', detail: p.id })));
    const next = button('Next project', () => {
      const i = (projects.indexOf(p) + 1) % projects.length;
      show(projects[i]);
      index[i].focus();
    });
    actions.append(next);
    const progress = h('span', 'arc-label');
    const count = () => {
      progress.textContent = solved.size + ' / ' + projects.length + ' connected';
    };
    count();
    function reveal(won: boolean) {
      if (won) solved.add(p.id);
      count();
      labels[answerSlot].querySelector('strong')!.textContent = parts[answerSlot];
      response.textContent = won
        ? 'Connected. Compare your diagram with the project notes.'
        : 'Diagram revealed. Try again by selecting this project.';
      source.hidden = false;
      challenge.hidden = true;
      next.focus({ preventScroll: true });
    }
    if (hide) {
      response.textContent = 'Which component belongs between these two?';
      const reference = [p.summary, ...p.tags].join(' ').toLowerCase();
      const others = projects
        .filter((other) => other !== p)
        .map((other) => nodes(other)[answerSlot])
        .filter((s) => s && !reference.includes(s.toLowerCase()));
      const options = [...new Set([parts[answerSlot], ...others])].slice(0, 3).sort();
      for (const item of options) {
        const choice = button(
          item,
          () => {
            if (item === parts[answerSlot]) reveal(true);
            else {
              choice.disabled = true;
              response.textContent = 'That belongs to a different project. Try another component.';
            }
          },
          'component',
        );
        challenge.append(choice);
      }
      challenge.append(button('Reveal notes', () => reveal(false), 'reveal'));
    } else response.textContent = solved.has(p.id) ? 'Connected' : '';
    exhibit.style.setProperty('--arc-color', p.accent);
    exhibit.replaceChildren(
      h('div', 'arc-row', h('span', 'arc-label', p.kicker + ' · ' + p.year), progress),
      h('h2', { text: p.title }),
      flow,
      response,
      challenge,
      source,
      actions,
    );
  }
  choices.append(...index);
  panel.append(choices, exhibit);
  show(projects.find((p) => p.id === selected) ?? projects[0]);
}

export function missionGuide(ctx: GameContext, panel: HTMLElement, openProject: (id: string) => void) {
  const query = h('input', {
    attrs: {
      type: 'search',
      'aria-label': 'Ask the guide',
      placeholder: 'Ask about a skill, project or mission',
      maxlength: 240,
      autocomplete: 'off',
    },
  });
  const form = h(
    'form',
    'arc-row',
    query,
    h('button', { class: 'btn btn-primary', text: 'Ask', attrs: { type: 'submit', 'data-archive-action': 'ask' } }),
  );
  const response = h('article', { class: 'arc-card', attrs: { 'aria-live': 'polite' } });
  let pending: AbortController | undefined;
  function ask(question: string) {
    pending?.abort();
    const entries: Answer[] = [];
    const result = answer(ctx.content, question, entries);
    present(result);
    if (result.mission || question.trim().length < 8 || ctx.quality.pressure) return;
    const controller = (pending = new AbortController());
    void selectEntry(entries, question, controller.signal).then((record) => {
      if (record && !controller.signal.aborted && response.isConnected) present(record, true);
    });
  }
  function present(result: Answer, local = false) {
    const actions = h('div', 'arc-row');
    if (result.project) actions.append(button('Open project lab', () => openProject(result.project!)));
    if (result.mission)
      actions.append(button('Open expeditions', () => ctx.events.emit('ui:tool', { id: 'expedition' }), 'expedition'));
    for (const link of result.links ?? []) actions.append(external(link.label, link.href));
    response.replaceChildren(
      h('span', 'arc-label', local ? 'On-device AI · Portfolio index' : result.mission ? 'Field log' : 'Portfolio index'),
      h('h2', { text: result.source }),
      h('p', { text: result.text }),
      actions,
    );
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    ask(query.value);
  };
  const prompts = ['Next mission', 'Who is ' + ctx.content.owner.name + '?', 'GPU compute', 'Experience', 'Contact'];
  const suggestions = h(
    'div',
    'arc-row',
    ...prompts.map((prompt) =>
      button(prompt, () => {
        query.value = prompt;
        ask(prompt);
      }),
    ),
  );
  panel.append(
    h('p', 'arc-fine', 'The guide searches portfolio entries and your field log on this device. Questions stay here.'),
    form,
    suggestions,
    response,
  );
  ask('Next mission');
  return () => pending?.abort();
}

export function careerMuseum(ctx: GameContext, panel: HTMLElement, openProject: (id: string) => void, start = 0) {
  const { experience, projects, now, owner } = ctx.content;
  const timeline = h('div', { class: 'arc-timeline', attrs: { role: 'group', 'aria-label': 'Career timeline' } });
  const display = h('article', { class: 'arc-card', attrs: { 'aria-live': 'polite' } });
  const entries = [...experience].reverse();
  const buttons = entries.map((e, i) => {
    const b = button('', () => select(i));
    b.append(h('span', 'arc-label', e.period), h('strong', { text: e.title }));
    return b;
  });
  function select(i: number) {
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    const e = entries[i];
    display.replaceChildren(h('span', 'arc-label', e.org), h('h2', { text: e.title }), h('p', { text: e.note }));
    const project = projects.find((item) => item.title === e.org);
    if (project)
      display.append(
        h(
          'div',
          'arc-row',
          button('Explore ' + project.title, () => openProject(project.id)),
        ),
      );
  }
  timeline.append(...buttons);
  panel.append(h('p', 'arc-fine', owner.name + ' · ' + owner.role), timeline, display);
  if (entries.length) select(entries[start] ? start : 0);
  if (!now.placeholder) {
    const current = h('div', 'arc-card', h('span', 'arc-label', 'Now'), h('h2', { text: now.headline }));
    for (const note of now.cards) {
      current.append(
        h('details', null, h('summary', { text: note.title + ' · ' + note.kicker }), h('p', { text: note.body })),
      );
    }
    panel.append(current);
  }
}

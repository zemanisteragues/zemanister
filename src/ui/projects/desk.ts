/**
 * Desktop demos. Task text stays in this game session. The little editor supports only the
 * motions shown on the keycaps. It compares edited text with the target and never runs it.
 */
import { h } from '../dom';
import { button, choice, readout } from './controls';

interface Task {
  name: string;
  group: string;
  done: boolean;
}

export function taskList() {
  const tasks: Task[] = [
    { name: 'Charge the rover', group: 'Base', done: true },
    { name: 'Record the radio check', group: 'Base', done: false },
    { name: 'Map the rim', group: 'Field', done: false },
    { name: 'Count the crystals', group: 'Field', done: false },
  ];
  let serial = 1;
  return (el: HTMLElement) => {
    let group = 'Base';
    let filter = 'All';
    const query = h('input', { attrs: { type: 'search', placeholder: 'Search this group', 'aria-label': 'Search tasks', maxlength: 80, autocomplete: 'off' } });
    const field = h('input', { attrs: { type: 'text', placeholder: 'New task · optional name', 'aria-label': 'New task', maxlength: 80, autocomplete: 'off' } });
    const list = h('ul', 'pd-tasks');
    const status = readout();
    function update(focus?: number, message = '') {
      const all = tasks.filter((task) => task.group === group);
      const results = all.filter((task) =>
        (filter === 'All' || (filter === 'Done') === task.done) &&
        task.name.toLowerCase().includes(query.value.trim().toLowerCase()));
      list.replaceChildren();
      const toggles = results.map((task, i) => {
        const toggle = button(task.name, () => {
          task.done = !task.done;
          update(i, task.name + (task.done ? ' completed. ' : ' reopened. '));
        }, 'pd-task');
        toggle.setAttribute('aria-pressed', String(task.done));
        toggle.setAttribute('aria-label', (task.done ? 'Reopen ' : 'Complete ') + task.name);
        const remove = button('×', () => {
          tasks.splice(tasks.indexOf(task), 1);
          update(i, 'Removed ' + task.name + '. ');
        });
        remove.setAttribute('aria-label', 'Remove ' + task.name);
        list.append(h('li', null, toggle, remove));
        return toggle;
      });
      if (!results.length) list.append(h('li', 'pd-note', 'No matching tasks in this group.'));
      status.textContent = message + group + ' · ' + all.filter((task) => task.done).length + ' of ' + all.length + ' done · ' + results.length + ' shown';
      if (focus !== undefined) (toggles[Math.min(focus, toggles.length-1)] ?? add).focus();
    }
    const filters = choice('View', ['All', 'Upcoming', 'Done'], filter, (value) => { filter = value; update(); });
    const add = button('Add task', () => {
      const name = field.value.trim() || 'Task ' + serial++;
      tasks.unshift({ name, group, done: false });
      field.value = query.value = '';
      if (filter === 'Done') filters.querySelector('button')!.click();
      update(undefined, 'Added ' + name + '. ');
      list.scrollTop = 0;
    }, 'pd-primary');
    field.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        add.click();
      }
    };
    query.oninput = () => update();
    el.append(h('h3', {text:'Plan a field trip'}),
      h('p', 'pd-note', 'Interactive sample · Choose a group to add, finish or remove tasks. Changes last until you reload.'),
      h('div', 'pd-split pd-desk',
        h('div', 'pd-stack', choice('Group', ['Base','Field'], group, (v) => { group = v; update(); }), filters, query),
        h('div', 'pd-stack', h('div', 'pd-entry', field, add), list)), status);
    update();
  };
}

const PUZZLES = [
  ['local orbit = 3', 'return or!bit'],
  ['local sky = "blue"', 'local sun! = 7', 'return sky, sun'],
  ['local co!unt = 0', 'count = co!unt + 1', 'return count'],
];
const KEYS = { h:'Left', j:'Down', k:'Up', l:'Right', '0':'Start', '$':'End', x:'Delete', u:'Undo' };

export function editor(el: HTMLElement) {
  let round = 0, row = 0, column = 0, moves = 0;
  let lines: string[] = [];
  const undo: { row: number; column: number; text: string }[] = [];
  const area = h('div', 'pd-code');
  const bar = h('div', 'pd-mode');
  const status = readout();
  const next = button('Next puzzle', () => {
    round = (round + 1) % PUZZLES.length;
    reset();
    keys.querySelector('button')?.focus();
  }, 'pd-primary');
  const reset = () => {
    lines = [...PUZZLES[round]];
    undo.length = 0;
    row = column = moves = 0;
    draw();
  };
  function draw() {
    const target = PUZZLES[round].map((l) => l.replace('!', ''));
    const solved = lines.every((text, i) => text === target[i]);
    const error = lines.some((text, i) => text.replace('!', '') !== target[i]);
    bar.textContent = 'NORMAL   •   puzzle ' + (round + 1) + ' / ' + PUZZLES.length + '   •   ' + moves + ' keys';
    area.replaceChildren();
    lines.forEach((text, i) => {
      const line = h('div', null, h('small', {text:String(i + 1)}));
      for (let j = 0; j < Math.max(1, text.length); j++) {
        const active = i === row && j === column;
        line.append(h('span', { class: active ? 'pd-cursor' : text[j] === '!' ? 'pd-bug' : '', text: text[j] || ' ' }));
      }
      area.append(line);
    });
    next.disabled = !solved;
    next.textContent = round === PUZZLES.length - 1 ? 'Play again' : 'Next puzzle';
    status.textContent = solved ? 'Solved in ' + moves + ' keys. ' + next.textContent + ' is ready.' :
      error ? 'A letter is missing. Press u to undo.' :
      'Line ' + (row + 1) + ', column ' + (column + 1) + ' · ' + (lines[row][column] === '!' ? 'On the extra mark. Press x.' : 'On ' + (lines[row][column] === ' ' ? 'a space' : lines[row][column]) + '.');
  }
  function press(key: string) {
    if (!next.disabled) return;
    const line = lines[row];
    moves++;
    if (key === 'j') row = Math.min(row + 1, lines.length-1);
    if (key === 'k') row = Math.max(row - 1, 0);
    if (key === 'h') column--;
    if (key === 'l') column++;
    if (key === '0') column = 0;
    if (key === '$') column = line.length-1;
    if (key === 'x' && line.length) {
      undo.push({ row, column, text: line });
      lines[row] = line.slice(0,column) + line.slice(column + 1);
    }
    if (key === 'u') {
      const step = undo.pop();
      if (step) {
        row = step.row;
        column = step.column;
        lines[row] = step.text;
      }
    }
    column = Math.max(0, Math.min(column, lines[row].length-1));
    draw();
  }
  const keys = h('div','pd-keys');
  for (const key of ['h','j','k','l','0','$','x','u'] as const) {
    const cap = button(KEYS[key], () => press(key));
    cap.prepend(h('kbd', { text: key }));
    keys.append(cap);
  }
  const keydown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing || !Object.hasOwn(KEYS, event.key)) return;
    event.preventDefault();
    press(event.key);
  };
  window.addEventListener('keydown', keydown, true);
  el.append(h('h3', {text:'Repair the script'}),
    h('p', 'pd-note', 'Editor challenge · Move the cursor onto each ! with h, j, k or l. Use x to remove only the extra marks.'),
    h('div','pd-terminal', area, bar), keys, status,
    h('div','pd-entry', button('Restart puzzle', reset), next));
  reset();
  return () => window.removeEventListener('keydown', keydown, true);
}

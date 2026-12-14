/**
 * One burst of messages sent at the same instant, through a fixed number of workers.
 * Each message takes one turn at a worker and two network legs. Event timers only mark
 * deliveries on the diagram. The reported times come from this model, never the network.
 */
import { h } from '../dom';
import { button, choice, readout } from './controls';

const TURN = 80;

export function relay(el: HTMLElement, still: boolean) {
  let batch = 12, delay = 100, workers = 1;
  let timer = 0;
  const messages = h('div', 'pd-messages');
  const queue = h('div', { class: 'pd-queue', attrs: { 'aria-hidden': true } });
  const status = readout();
  const last = h('b');
  const count = h('b');
  const input = h('input', { attrs: { type: 'text', maxlength: 48, 'aria-label': 'Test message', placeholder: 'Can you see the Moon?', autocomplete: 'off' } });
  function stop() { clearTimeout(timer); }
  function update(play = false) {
    stop();
    const duration = 2 * delay + Math.ceil(batch / workers) * TURN;
    const first = 2 * delay + TURN;
    last.textContent = duration + ' ms';
    count.textContent = String(batch - workers > 0 ? batch - workers : 0);
    const text = input.value.trim() || input.placeholder;
    const source = h('p', 'pd-sender', text);
    const recipient = h('p', 'pd-receiver');
    const delivered = h('p', 'pd-label');
    const packets = Array.from({ length: batch }, () => h('span'));
    messages.replaceChildren(source, delivered, recipient);
    queue.replaceChildren(...packets);
    function mark(n: number) {
      for (let i = 0; i < packets.length; i++) packets[i].classList.toggle('is-received', i < n);
      delivered.textContent = n + ' / ' + batch + ' delivered';
      recipient.textContent = n ? text : 'Awaiting delivery';
      if (n === batch) status.textContent = 'Delivered ' + batch + '. First message in ' + first + ' ms, last in ' + duration + ' ms.';
    }
    mark(0);
    if (!play) {
      status.textContent = 'Allow ' + first + ' ms for the first message. Send the burst to see the queue drain.';
    } else if (still) {
      mark(batch);
    } else {
      const start = performance.now();
      status.textContent = 'Sending ' + batch + ' through the local relay…';
      const tick = () => {
        const elapsed = performance.now() - start;
        const turns = Math.max(0, Math.floor((elapsed - 2 * delay) / TURN));
        const n = Math.min(batch, workers * turns);
        mark(n);
        if (n < batch) timer = window.setTimeout(tick, Math.max(1, first + turns * TURN - elapsed));
      };
      timer = window.setTimeout(tick, first);
    }
  }
  const send = button('Send burst', () => update(true), 'pd-primary');
  input.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    update(true);
  };
  el.append(h('h3', {text:'Message relay'}),
    h('p', 'pd-note', 'Local simulation · Send copies of one message. Each travels two legs and needs ' + TURN + ' ms on one worker.'),
    h('div', 'pd-split',
      h('div', 'pd-plot pd-relay',
        h('div','pd-stats', h('div', null,'Peak queue',count), h('div', null,'Last delivery',last)),
        messages, queue),
      h('div','pd-stack',
        choice('Messages', [1, 12, 24], batch, (n) => { batch = n; update(); }),
        choice('Delay per leg', [20, 100, 400], delay, (n) => { delay = n; update(); }, (n) => n + ' ms'),
        choice('Workers', [1, 2, 4], workers, (n) => { workers = n; update(); }))),
    h('div','pd-entry', input, send),
    status);
  update();
  return stop;
}

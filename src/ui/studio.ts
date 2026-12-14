/**
 * Guitar and vinyl share a sixteen-step overdub. Notes are MIDI pitches plus two
 * signed scratch strokes. Only visitor-entered events are kept, never sampled audio.
 * Timers run in the paused dialog and stop on close or when the tab goes away.
 */
import type { GameContext } from '../types';
import { h } from './dom';
import { registerTool } from './tools';
import './styles/studio.css';

const KEY = 'zemanister.loop.v1';
const STEPS = 16;
const VOICINGS = {
  Open: [40, 45, 50, 55, 59, 64],
  D: [0, 0, 50, 57, 62, 66],
  G: [43, 47, 50, 55, 59, 67],
  Am: [0, 45, 52, 57, 60, 64],
  C: [0, 48, 52, 55, 60, 64],
};
type Voicing = keyof typeof VOICINGS;
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const label = (value: number) =>
  value === 0 ? '·' : value < 0 ? (value === -1 ? '↶' : '↷') : NAMES[value % 12] + (Math.floor(value / 12) - 1);

export function createStudio(ctx: GameContext) {
  const notes = new Int8Array(STEPS);
  const debug = { notes, plays: 0, scratches: 0, playing: false, cursor: 0, tempo: 100 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (
      Array.isArray(saved) &&
      saved.length === STEPS &&
      saved.every((n) => Number.isInteger(n) && ((n >= -2 && n <= 0) || (n >= 40 && n <= 67)))
    )
      notes.set(saved);
  } catch {
    /* Session only. */
  }
  const remove = registerTool(ctx, {
    id: 'music',
    title: 'Guitar & vinyl',
    kicker: 'Mars + Jupiter · Sound studio',
    description: 'Pluck strings, scratch a record and build a 16-step loop.',
    mount(body, options) {
      let timer = 0;
      let chord: Voicing = options.detail === 'guitar' ? 'D' : 'Open';
      const status = h('p', { class: 'studio-status', attrs: { role: 'status' } });
      const control = (text: string, on: () => void, cls = 'btn btn-ghost') => {
        const b = h('button', { class: cls, text, attrs: { type: 'button' } });
        b.onclick = on;
        return b;
      };
      function play(midi: number, delay = 0) {
        if (!midi) return;
        if (midi > 0) ctx.events.emit('music:play', { midi, delay });
        else ctx.events.emit('music:play', { scratch: midi === -1 ? -1.1 : 1.1 });
        debug.plays++;
      }
      const slots = Array.from(notes, (_, i) =>
        control(
          '',
          () => {
            debug.cursor = i;
            play(notes[i]);
            paint();
          },
          'studio-slot',
        ),
      );
      function paint() {
        slots.forEach((b, i) => {
          b.textContent = label(notes[i]);
          const sound = notes[i] === -1 ? 'reverse scratch' : notes[i] === -2 ? 'forward scratch' : notes[i] ? label(notes[i]) : 'rest';
          b.setAttribute('aria-label', 'Step ' + (i + 1) + ', ' + sound);
          b.setAttribute('aria-pressed', String(debug.cursor === i));
        });
      }
      function write(value: number) {
        // Give the edit cursor to the player before a playback tick can advance it.
        if (debug.playing) stop();
        notes[debug.cursor] = value;
        debug.cursor = (debug.cursor + 1) % STEPS;
        paint();
        try {
          localStorage.setItem(KEY, JSON.stringify([...notes]));
        } catch {
          status.textContent = 'This loop is available until you leave.';
        }
      }
      const record = control('Write notes', () => {
        const on = record.getAttribute('aria-pressed') !== 'true';
        record.setAttribute('aria-pressed', String(on));
        status.textContent = on ? 'Play a string or scratch to fill the selected step.' : 'Free play. Select a step to hear it.';
      });
      record.setAttribute('aria-pressed', 'false');
      const recording = () => record.getAttribute('aria-pressed') === 'true';
      function tick() {
        if (!debug.playing) return;
        play(notes[debug.cursor]);
        paint();
        timer = window.setTimeout(() => {
          debug.cursor = (debug.cursor + 1) % STEPS;
          tick();
        }, 30000 / debug.tempo);
      }
      function stop() {
        window.clearTimeout(timer);
        debug.playing = false;
        run.textContent = 'Play loop';
      }
      const run = control(
        'Play loop',
        () => {
          if (debug.playing) {
            stop();
            return;
          }
          if (!notes.some(Boolean)) {
            status.textContent = 'Choose Write notes, then pluck a string or scratch the disc.';
            return;
          }
          debug.playing = true;
          debug.cursor = 0;
          run.textContent = 'Stop';
          tick();
        },
        'btn btn-primary',
      );
      const tempo = h('span', { class: 'studio-tempo', attrs: { role: 'status' } });
      const slower = control('− 5', () => change(-5));
      const faster = control('+ 5', () => change(5));
      slower.setAttribute('aria-label', 'Decrease tempo by 5 BPM');
      faster.setAttribute('aria-label', 'Increase tempo by 5 BPM');
      function change(delta: number) {
        debug.tempo = Math.max(50, Math.min(180, debug.tempo + delta));
        tempo.textContent = debug.tempo + ' BPM';
      }
      change(0);
      const strings = h('div', 'studio-strings');
      const select = (key: Voicing) => {
        chord = key;
        tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.textContent === key)));
        strings.replaceChildren(
          ...VOICINGS[key].map((value, i) => {
            const button = control(
              value ? label(value) : '×',
              () => {
                play(value);
                if (recording()) write(value);
              },
              'studio-string',
            );
            button.disabled = !value;
            button.style.setProperty('--gauge', 3 - i * 0.4 + 'px');
            button.setAttribute('aria-label', 'String ' + (6 - i) + (value ? ' ' + label(value) : ' muted'));
            return button;
          }),
        );
      };
      const tabs = (Object.keys(VOICINGS) as Voicing[]).map((key) => control(key, () => select(key)));
      select(chord);
      const strum = control('Strum', () => {
        let i = 0;
        for (const n of VOICINGS[chord])
          if (n) {
            play(n, i++ * 0.029);
            if (recording()) write(n);
          }
      });
      const disc = control('33⅓', () => {}, 'studio-disc');
      disc.setAttribute('aria-label', 'Scratch record. Drag, or press to scratch forwards.');
      const scratch = (direction: number) => {
        debug.scratches++;
        ctx.events.emit('music:play', { scratch: direction });
        if (recording()) write(direction < 0 ? -1 : -2);
      };
      let angle = 0,
        last = 0,
        stroke = 0,
        moved = false;
      function bearing(e: PointerEvent) {
        const r = disc.getBoundingClientRect();
        return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
      }
      disc.onpointerdown = (e) => {
        moved = false;
        last = bearing(e);
        stroke = 0;
        disc.setPointerCapture(e.pointerId);
      };
      disc.onpointermove = (e) => {
        if (!disc.hasPointerCapture(e.pointerId)) return;
        const now = bearing(e);
        const delta = Math.atan2(Math.sin(now - last), Math.cos(now - last));
        last = now;
        angle += delta;
        stroke += delta;
        if (!ctx.reducedMotion) disc.style.transform = 'rotate(' + angle + 'rad)';
        if (Math.abs(stroke) > 0.32) {
          moved = true;
          scratch(stroke * 2.2);
          stroke = 0;
        }
      };
      disc.onclick = (e) => {
        if (!e.detail || !moved) scratch(1);
      };
      const unmute = control('Turn sound on', () => {
        ctx.audio.unlock();
        ctx.audio.setMuted(false);
      });
      const syncMute = () => {
        unmute.hidden = !ctx.audio.muted;
      };
      syncMute();
      const off = ctx.events.on('audio:mute', syncMute);
      const guitar = h('div', 'studio-guitar', h('div', 'studio-line', ...tabs, strum), strings);
      const vinyl = h(
        'div',
        'studio-vinyl',
        disc,
        h(
          'div',
          'studio-line',
          control('Reverse', () => scratch(-1)),
          control('Forward', () => scratch(1)),
        ),
      );
      if (options.detail === 'turntable') disc.dataset.autofocus = '';
      status.textContent = 'Drag the vinyl or play a string. Enable Write notes to compose. The loop saves on this device.';
      body.append(
        h(
          'div',
          'studio',
          h('div', 'studio-line', unmute, status),
          h('div', 'studio-boards', guitar, vinyl),
          h('div', 'studio-sequence', ...slots),
          h(
            'div',
            'studio-line',
            run,
            record,
            control('Rest', () => write(0)),
            control('Clear', () => {
              stop();
              notes.fill(0);
              debug.cursor = STEPS - 1;
              write(0);
            }),
            slower,
            tempo,
            faster,
          ),
        ),
      );
      paint();
      document.addEventListener('visibilitychange', stop);
      return () => {
        off();
        stop();
        document.removeEventListener('visibilitychange', stop);
      };
    },
  });
  return { debug, dispose: remove };
}

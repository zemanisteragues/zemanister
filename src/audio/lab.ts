/**
 * Review aid (?soundlab=1): THE MIXING DESK. A small panel over the canvas for the first
 * listening, so that tuning the sound is moving sliders and pressing one button instead of a
 * hunt through source files. Fetched only with the parameter and installed as the system
 * `soundlab` (main.ts); without it there is no chunk, no element and no cost.
 *
 * WHY. Nobody has heard any of the audio: every level in it is reckoned. The owner listens,
 * moves what is wrong, and hands the numbers back.
 *
 * WHAT IS ON IT.
 *   Meters    every bus, the output's peak and the limiter's reduction, ten times a second.
 *   Mix       a slider for every trim of the mix (audio/graph.ts MIX). A trim HOLDS: the graph
 *             keeps one copy that every fade and every change of world reads. A slider shows
 *             that copy: one moved while there is no graph (before the start, or muted) is not
 *             taken and goes back to the mix as it stands.
 *   Score     the Music level; the energy on AUTO or held by hand; each stem on, off or alone;
 *             the room the pad and the motor are making; another world's bed and score played
 *             where the rover stands; tempo, bar, station.
 *   Levels    a slider for every line of the score's table (score/voices.ts LEVEL).
 *   Play      every one-shot, each `tone` voice, and each loop held while its box is ticked.
 *   Numbers   COPY NUMBERS: the mix, LEVEL and the heard world's own levels as JSON, named as
 *             the tables in graph.ts, voices.ts and the world's sound.ts name them, on the
 *             clipboard and in a text box. Nothing leaves the browser.
 *
 * THE LISTENING SHEET (about forty-five minutes; what no script can judge). On each of the
 * worlds, five stops: (1) parked at the port for a minute, Music switched Off and back (at the
 * black hole the first stop is the pier's head, not the port: its organ is earned by going
 * in); (2) a steady drive of a minute; (3) boost down a straight, twice; (4) at a card; (5)
 * the world's activity or its force (the garden, the gale, the geysers, the edge of the
 * hole). At each: is anything unpleasant; is anything inaudible; does the music answer the
 * driving; on a world with a second melody, is it the landing's own; then move the trims and
 * the levels until it is right and press Copy numbers. Once from the seat (the cockpit view:
 * the motor 3 dB up, the bed 2 dB down). Then one trip by ship and one by the rover's own
 * flight, the fall, and the tesseract with its loose shelf (a dot, a dash, a letter set, the
 * word read back). Once on a phone's own speaker: is the bass there.
 *
 * RULES IT KEEPS. Plain DOM and native controls: every one is reached by Tab and worked by
 * the keyboard, by a finger and by a mouse (the game's keys pass form fields by, and a pad
 * needs none: this is a tool for a desk, not a part of the visit). It changes nothing by
 * itself and stores nothing: a reload is the mix as it is written. The meters are redrawn ten
 * times a second, not every frame, and only while the game runs. `dispose` takes the panel
 * away, lets go of every loop it held and gives the previewed world back.
 *
 * DEBUG: `window.__zemanister.systems.soundlab.debug`: `open` (the panel is unfolded),
 * `trims()` (the mix as it stands), `copy()` (what Copy numbers yields, as text).
 */
import './lab.css';
import { WORLD_IDS, WORLDS } from '../config';
import type { GameContext, LoopName, MusicLevel, SfxName, System, WorldId } from '../types';
import { h } from '../ui/dom';
import type { AudioDebug, ZemanisterAudio } from './audio';
import type { AudioLevels, MeterKey, TrimKey } from './graph';
import { LOOP_NAMES } from './loops';
import type { StemName } from './score';
import type { LevelKey } from './score/voices';

export interface SoundLab extends System {
  readonly debug: {
    /** The panel is unfolded. */
    readonly open: boolean;
    /** The mix as it stands. */
    trims(): Readonly<Record<string, number>>;
    /** What Copy numbers yields. */
    copy(): string;
  };
}

/** Seconds between two readings of the meters. */
const METER_EVERY = 0.1;
/** The quietest a meter shows, decibels. */
const METER_FLOOR = -72;
/** What a held loop is fed. */
const LOOP_LEVEL = 0.8;

const METERS: readonly MeterKey[] = ['master', 'engine', 'ambience', 'sfx', 'music', 'score', 'water', 'loops'];
const TRIMS: readonly TrimKey[] = ['engine', 'ambience', 'sfx', 'music', 'score', 'water', 'loops', 'ui', 'reverb', 'delay', 'output'];
const STEMS: readonly StemName[] = ['hold', 'pulse', 'arp', 'lead'];
const MUSIC: readonly { level: MusicLevel; label: string }[] = [
  { level: 0, label: 'Off' },
  { level: 1, label: 'Low' },
  { level: 2, label: 'Mid' },
  { level: 3, label: 'High' },
];
/** Every one-shot: a name added to SfxName does not compile until it has a button here. */
const SOUNDS: Record<SfxName, true> = {
  'ui-hover': true,
  'ui-open': true,
  'ui-close': true,
  zone: true,
  focus: true,
  ping: true,
  hop: true,
  land: true,
  boost: true,
  respawn: true,
  countdown: true,
  go: true,
  checkpoint: true,
  finish: true,
  record: true,
  buzzer: true,
  score: true,
  whistle: true,
  collect: true,
  splash: true,
  save: true,
  miss: true,
  ignite: true,
  stage: true,
  cutoff: true,
  latch: true,
  hatch: true,
  thunder: true,
  strike: true,
};
const TONES = ['chime', 'pluck', 'pad', 'bass'] as const;
const LOOPS: readonly LoopName[] = [...LOOP_NAMES, 'wind', 'storm', 'drone'];

/** A level as decibels, for a meter's text. */
function decibels(level: number): string {
  return level > 0 ? `${Math.max(METER_FLOOR, 20 * Math.log10(level)).toFixed(1)} dB` : 'silent';
}

/** How much of a meter's bar a level fills, 0 … 100. */
function fill(level: number): number {
  if (!(level > 0)) return 0;
  return Math.min(100, Math.max(0, (1 - (20 * Math.log10(level)) / METER_FLOOR) * 100));
}

export function createSoundLab(ctx: GameContext): SoundLab {
  const audio = ctx.audio as ZemanisterAudio | undefined;
  const desk: AudioDebug | null = audio?.debug ?? null;
  let open = true;
  let wait = 0;
  /** Loops held on the desk: fed every frame while ticked. */
  const holding = new Set<LoopName>();

  const root = h('aside', { class: 'soundlab', attrs: { 'aria-label': 'Mixing desk' } });
  // A drag on a slider is not a drag on the view behind it.
  root.addEventListener('pointerdown', (event) => event.stopPropagation());
  root.addEventListener('wheel', (event) => event.stopPropagation());

  const fold = h('button', { class: 'soundlab-fold', text: 'Hide', attrs: { type: 'button', 'aria-expanded': 'true' } });
  const body = h('div', 'soundlab-body');
  fold.addEventListener('click', () => {
    open = !open;
    body.hidden = !open;
    fold.textContent = open ? 'Hide' : 'Show';
    fold.setAttribute('aria-expanded', String(open));
  });
  root.append(h('header', 'soundlab-head', h('strong', { text: 'Mixing desk' }), fold), body);

  const section = (title: string, ...children: Node[]): HTMLElement => h('section', 'soundlab-part', h('h3', { text: title }), ...children);
  /** A labelled slider that shows its number; `set` is called with every move. */
  const slider = (label: string, least: number, most: number, step: number, value: number, set: (value: number) => void): { row: HTMLElement; input: HTMLInputElement; show(value: number): void } => {
    const input = h('input', { attrs: { type: 'range', min: least, max: most, step, value, 'aria-label': label } });
    const shown = h('output', { text: value.toFixed(3) });
    const show = (next: number): void => {
      input.value = String(next);
      shown.textContent = next.toFixed(3);
    };
    input.addEventListener('input', () => {
      const next = Number(input.value);
      shown.textContent = next.toFixed(3);
      set(next);
    });
    return { row: h('label', 'soundlab-row', h('span', { text: label }), input, shown), input, show };
  };

  if (!desk) {
    body.append(h('p', { text: 'There is no audio system on this page.' }));
  }

  /* ---------------------------------------------------------------- meters */

  const bars = new Map<string, { bar: HTMLElement; text: HTMLElement }>();
  const meterRows: HTMLElement[] = [];
  for (const key of [...METERS, 'peak', 'limiter']) {
    const bar = h('i', 'soundlab-bar');
    const text = h('output', { text: 'silent' });
    bars.set(key, { bar, text });
    meterRows.push(h('div', 'soundlab-row', h('span', { text: key }), h('span', 'soundlab-meter', bar), text));
  }

  /* ------------------------------------------------------------------ mix */

  const trims = TRIMS.map((key) => ({ key, ...slider(key, 0, 2, 0.01, desk ? (desk.trims()[key] ?? 1) : 1, (value) => desk?.trim(key, value)) }));

  /* ---------------------------------------------------------------- score */

  const score = desk?.score ?? null;
  const levelPick = h('select', { attrs: { 'aria-label': 'Music level' } }, ...MUSIC.map(({ level, label }) => h('option', { text: label, attrs: { value: level } })));
  levelPick.value = String(score?.level ?? 2);
  levelPick.addEventListener('change', () => score?.set(Number(levelPick.value) as MusicLevel));

  const auto = h('input', { attrs: { type: 'checkbox', checked: true, 'aria-label': 'Energy follows the game' } });
  const energy = slider('energy', 0, 1, 0.01, 0, (value) => {
    if (!auto.checked) score?.pin(value);
  });
  energy.input.disabled = true;
  auto.addEventListener('change', () => {
    energy.input.disabled = auto.checked;
    score?.pin(auto.checked ? null : Number(energy.input.value));
  });

  const stemBoxes = STEMS.map((stem) => {
    const box = h('input', { attrs: { type: 'checkbox', checked: true } });
    box.addEventListener('change', () => score?.sound(stem, box.checked));
    const solo = h('button', { text: 'alone', attrs: { type: 'button', 'aria-label': `${stem} alone` } });
    solo.addEventListener('click', () => {
      score?.only(stem);
      stemBoxes.forEach((other) => {
        other.box.checked = other.stem === stem;
      });
    });
    return { stem, box, solo };
  });
  const allStems = h('button', { text: 'all stems', attrs: { type: 'button' } });
  allStems.addEventListener('click', () => {
    score?.only(null);
    stemBoxes.forEach((other) => {
      other.box.checked = true;
    });
  });

  const worldPick = h(
    'select',
    { attrs: { 'aria-label': 'World whose bed and score are played here' } },
    h('option', { text: "the rover's own", attrs: { value: '' } }),
    ...WORLD_IDS.map((id) => h('option', { text: WORLDS[id]?.name ?? id, attrs: { value: id } })),
  );
  worldPick.addEventListener('change', () => score?.preview(worldPick.value === '' ? null : (worldPick.value as WorldId)));
  const nowLine = h('output', { class: 'soundlab-line', text: '' });
  const roomLine = h('output', { class: 'soundlab-line', text: '' });

  /* --------------------------------------------------------------- levels */

  const levelRows: HTMLElement[] = [];
  if (score) {
    const table = score.levelTable();
    for (const key of Object.keys(table) as LevelKey[]) {
      const line = table[key];
      levelRows.push(slider(key, line.least, line.most, line.step, line.value, (value) => score.tune(key, value)).row);
    }
  }

  /* ----------------------------------------------------------------- play */

  const sounds = (Object.keys(SOUNDS) as SfxName[]).map((name) => {
    const button = h('button', { text: name, attrs: { type: 'button' } });
    button.addEventListener('click', () => audio?.play(name));
    return button;
  });
  const tones = TONES.map((voice) => {
    const button = h('button', { text: voice, attrs: { type: 'button', 'aria-label': `A note on the ${voice} voice` } });
    button.addEventListener('click', () => audio?.tone(13, { voice }));
    return button;
  });
  const loops = LOOPS.map((name) => {
    const box = h('input', { attrs: { type: 'checkbox' } });
    box.addEventListener('change', () => {
      if (box.checked) holding.add(name);
      else holding.delete(name);
    });
    return h('label', 'soundlab-tick', box, h('span', { text: name }));
  });

  /* -------------------------------------------------------------- numbers */

  /** The mix, LEVEL and the heard world's own levels, as the three tables name them. */
  const numbers = (): string => {
    if (!desk) return '{}';
    const level: Record<string, number> = {};
    const table = desk.score.levelTable();
    for (const key of Object.keys(table) as LevelKey[]) level[key] = table[key].value;
    const world = desk.score.world;
    let heard: unknown = null;
    if (world !== 'none') {
      const described = desk.score.describe(world);
      heard = {
        world,
        bpm: described.bpm,
        hold: { kind: described.hold.kind, level: described.hold.level, cutoff: described.hold.cutoff },
        pulse: described.pulse ? { level: described.pulse.level, from: described.pulse.from, floor: described.pulse.floor } : null,
        arp: described.arp ? { level: described.arp.level, from: described.arp.from } : null,
        lead: described.lead ? { level: described.lead.level, from: described.lead.from } : null,
      };
    }
    return JSON.stringify({ MIX: desk.trims(), LEVEL: level, music: desk.score.level, score: heard }, null, 2);
  };
  const box = h('textarea', { attrs: { readonly: true, rows: 6, 'aria-label': 'The numbers, as JSON' } });
  const copy = h('button', { text: 'Copy numbers', attrs: { type: 'button' } });
  copy.addEventListener('click', () => {
    const text = numbers();
    box.value = text;
    // The clipboard may be refused (no permission, an insecure page): the text box has it either way.
    navigator.clipboard?.writeText(text).catch(() => undefined);
  });

  if (desk) {
    body.append(
      section('Meters', ...meterRows),
      section('Mix', ...trims.map((trim) => trim.row)),
      section(
        'Score',
        h('label', 'soundlab-row', h('span', { text: 'Music' }), levelPick),
        h('label', 'soundlab-tick', auto, h('span', { text: 'energy on AUTO' })),
        energy.row,
        h('div', 'soundlab-stems', ...stemBoxes.map(({ stem, box: tick, solo }) => h('span', 'soundlab-stem', h('label', 'soundlab-tick', tick, h('span', { text: stem })), solo)), allStems),
        h('label', 'soundlab-row', h('span', { text: 'World' }), worldPick),
        nowLine,
        roomLine,
      ),
      section('Levels', ...levelRows),
      section('Play', h('div', 'soundlab-keys', ...sounds), h('div', 'soundlab-keys', ...tones), h('div', 'soundlab-keys', ...loops)),
      section('Numbers', copy, box),
    );
  }
  // Inside the interface's own root, so that the pause menu and the page view still cover it
  // (that root is one layer of the page: outside it the desk would lie over every dialog).
  (document.getElementById('ui') ?? document.body).append(root);

  /** Ten times a second: the meters, and what the score says of itself. */
  const read = (): void => {
    if (!desk) return;
    const levels: AudioLevels = desk.levels();
    for (const key of METERS) {
      const meter = bars.get(key);
      if (!meter) continue;
      meter.bar.style.width = `${fill(levels[key])}%`;
      meter.text.textContent = decibels(levels[key]);
    }
    const peak = bars.get('peak');
    if (peak) {
      peak.bar.style.width = `${fill(levels.peak)}%`;
      peak.text.textContent = decibels(levels.peak);
    }
    const limiter = bars.get('limiter');
    if (limiter) {
      const reduction = desk.info().reduction;
      limiter.bar.style.width = `${Math.min(100, -reduction * 5)}%`;
      limiter.text.textContent = `${reduction.toFixed(1)} dB`;
    }
    // A trim moved while there was no graph (before the start, or muted) was not taken, and a graph
    // built since starts from the mix as written: the slider shows the mix as it stands. Written
    // only where it differs, and never under the hand that is moving it.
    const mix = desk.trims();
    for (const trim of trims) {
      const value = mix[trim.key] ?? 1;
      if (document.activeElement !== trim.input && Number(trim.input.value) !== value) trim.show(value);
    }
    const playing = desk.score;
    if (auto.checked) energy.show(playing.energy);
    if (Number(levelPick.value) !== playing.level) levelPick.value = String(playing.level);
    nowLine.textContent =
      playing.world === 'none'
        ? 'no score yet (start the visit; Music not Off)'
        : `${playing.world}: ${playing.bpm} bpm, bar ${playing.bar}, station ${playing.station >= 0 ? '+' : ''}${playing.station}, ${playing.sources} oscillators`;
    roomLine.textContent = `the pad keeps ${playing.room.pad.toFixed(2)}, the motor ${playing.room.engine.toFixed(2)}`;
  };

  return {
    update(dt) {
      for (const name of holding) audio?.loop(name, LOOP_LEVEL);
      if (!open) return;
      wait -= dt;
      if (wait > 0) return;
      wait = METER_EVERY;
      read();
    },
    dispose() {
      holding.clear();
      score?.pin(null);
      score?.only(null);
      score?.preview(null);
      root.remove();
    },
    debug: {
      get open() {
        return open;
      },
      trims: () => (desk ? desk.trims() : {}),
      copy: numbers,
    },
  };
}

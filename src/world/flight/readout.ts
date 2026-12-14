/**
 * What a ship's trip says on the HUD: one standing readout ('ui:readout'), fed every frame of
 * the trip, with a title for the leg, one or two labelled values (where it is bound and how
 * far that is built; or the height and the load on the rover; the pace at the helm), a line
 * under them, and one line for screen readers per leg.
 *
 * WHY. A trip is played: the HUD stays up and nothing is written on a curtain. So what the
 * trip is doing, why it waits (the places below, the ship's rooms, the load, a hold), what the
 * rover weighs under a burn ("2.2 g": the weight is felt, and it is said) and what the visitor
 * can do next ("Cross to the ship: thrust ahead") all stand in the one place the HUD has for
 * such a thing.
 *
 * RULES. One payload, reused; no string is made in a frame. Every string is this file's own
 * or comes out of a table made once: METRES, LOADS, PACES, PERCENTS and TETHER at start, and
 * the lines that name the trip's two worlds once per trip (`begin`). The words are the site's
 * own copy, none about the owner; the two ships are "the Moon lander" and "the Mars ship" and
 * nothing else. `say` changes once per leg, not with the numbers. `clear` takes the readout
 * away at once; unfed, the HUD lets it go by itself.
 *
 * DEBUG: `title`, `note` and `said` (what it last sent) show as `state.readout` of the
 * flight's (`window.__zemanister.systems.flight.debug`).
 */
import { WORLDS } from '../../config';
import type { GameContext, GameEvents, ShipId, WorldId } from '../../types';
import type { Route } from './plan';

const READOUT_ID = 'flight';

/* The titles: what the leg is. */
export const TITLE = {
  doors: 'Doors closing',
  count: ['Lift-off in 3', 'Lift-off in 2', 'Lift-off in 1'],
  climb: 'Climbing',
  space: 'Open space',
  docked: 'Docked',
  holding: 'Holding in open space',
  landing: 'Landing',
  down: 'Touchdown',
} as const;

/* The notes: why it waits, and what there is to do. */
export const NOTE = {
  none: '',
  helm: 'Use the helm pad to take the controls',
  places: 'Holding for the places below',
  shipAhead: 'Ahead: the Mars ship',
  landerAhead: 'Ahead: the Moon lander',
  rooms: 'Making the ship ready',
  crossOut: 'Cross to the ship: thrust ahead · or look round outside',
  crossHome: 'Cross to the lander: cargo deck, south door · or look round outside',
  drawn: 'The ship draws the rover across',
  windows: 'Windows: up the well, hold Rise',
  hold: 'Use the pad to go on',
  guide: 'Pad guide',
  weight: 'Weight is back',
} as const;

const METRES: readonly string[] = Array.from({ length: 401 }, (_, m) => `${m} m`);
const LOADS: readonly string[] = Array.from({ length: 61 }, (_, tenth) => `${(tenth / 10).toFixed(1)} g`);
const PACES: readonly string[] = Array.from({ length: 31 }, (_, tenth) => `${(tenth / 10).toFixed(1)}×`);
const PERCENTS: readonly string[] = Array.from({ length: 101 }, (_, share) => `${share}%`);
const TETHER: readonly string[] = Array.from({ length: 81 }, (_, m) => `Tether: ${m} m left`);

const SHIP_NAME: Readonly<Record<ShipId, string>> = { lander: 'the Moon lander', liner: 'the Mars ship' };
const SHIP_TITLE: Readonly<Record<ShipId, string>> = { lander: 'The Moon lander', liner: 'The Mars ship' };

/** The lines of one trip that name its worlds: made by `begin`, once. */
export interface TripLines {
  /** "Mars 0%" … "Mars 100%": the load, for the note. */
  readonly loading: readonly string[];
  readonly say: {
    readonly board: string;
    readonly countdown: string;
    readonly ascent: string;
    readonly away: string;
    readonly rendezvous: string;
    readonly cross: string;
    readonly drawn: string;
    readonly cruise: string;
    readonly holding: string;
    readonly arrive: string;
    readonly descent: string;
    readonly touchdown: string;
  };
}

interface Cell {
  label: string;
  value: string;
  fine: string;
}

export interface TripReadout {
  /** A trip begins: its lines are made. `first`: the ship the rover leaves in. */
  begin(route: Route, from: WorldId, to: WorldId, first: ShipId): TripLines;
  /** This frame's title, note and spoken line: each one of this file's strings or of the trip's lines. */
  words(title: string, note: string, say: string): void;
  /** The values: where it is bound and how far that is built (`share` 0 … 1; below 0: no share shown). */
  bound(share: number): void;
  /** The values: metres above the ground and the load on the rover in g. */
  height(metres: number, load: number): void;
  /** The values: where it is bound, and the pace the helm runs the clock at. */
  pace(share: number, pace: number): void;
  /** "Tether: 12 m left", for a rover `left` metres from the tether's end. */
  tether(left: number): string;
  send(): void;
  clear(): void;
  readonly title: string;
  readonly note: string;
  readonly said: string;
}

export function makeReadout(ctx: GameContext): TripReadout {
  const bound: Cell = { label: 'To', value: '', fine: '' };
  const height: Cell = { label: 'Height', value: METRES[0], fine: '' };
  const load: Cell = { label: 'Load', value: LOADS[10], fine: '' };
  const pace: Cell = { label: 'Pace', value: PACES[10], fine: '' };
  const boundOnly: readonly Cell[] = [bound];
  const heightAndLoad: readonly Cell[] = [height, load];
  const boundAndPace: readonly Cell[] = [bound, pace];
  const readout: { id: string; title: string; cells: readonly Cell[]; note: string; say: string } = { id: READOUT_ID, title: '', cells: boundOnly, note: '', say: '' };
  const none: GameEvents['ui:readout'] = { id: READOUT_ID, title: '', cells: [] };
  let fed = false;

  const index = (value: number, last: number): number => Math.min(last, Math.max(0, Math.round(value)));
  const share = (value: number): string => (value < 0 || value >= 1 ? '' : PERCENTS[index(value * 100, 99)]);

  return {
    begin(route, from, to, first) {
      const there = WORLDS[to];
      const here = WORLDS[from];
      bound.value = there.name;
      bound.fine = '';
      const toIt = there.words.inSentence;
      const second: ShipId = route === 'out' ? 'liner' : 'lander';
      return {
        loading: PERCENTS.map((percent) => `${there.name} ${percent}`),
        say: {
          board: `Doors closing. To ${toIt}.`,
          countdown: `Rover aboard ${SHIP_NAME[first]}. Lift-off in three. Use the helm pad to take the controls.`,
          ascent: `Lift-off. ${here.name} falls away below.`,
          away: `Open space. ${there.name} is ahead.`,
          rendezvous: route === 'across' ? '' : `Open space. ${SHIP_TITLE[second]} is coming in to dock.`,
          cross:
            route === 'out'
              ? 'Docked. Cross to the ship: thrust ahead, or look round outside.'
              : 'Docked. Cross to the lander: cargo deck, south door, or look round outside.',
          drawn: 'The ship draws the rover across.',
          cruise: `Open space. ${there.name} is ahead. Windows: up the well, hold Rise.`,
          holding: 'Holding in open space. Use the pad to go on.',
          arrive: `Landing on ${toIt}. Weight is back.`,
          descent: `Coming down on ${toIt}.`,
          touchdown: `Touchdown on ${toIt}.`,
        },
      };
    },
    words(title, note, say) {
      readout.title = title;
      readout.note = note;
      readout.say = say;
    },
    bound(value) {
      bound.fine = share(value);
      readout.cells = boundOnly;
    },
    height(metres, g) {
      height.value = METRES[index(metres, METRES.length - 1)];
      load.value = LOADS[index(g * 10, LOADS.length - 1)];
      readout.cells = heightAndLoad;
    },
    pace(value, rate) {
      bound.fine = share(value);
      pace.value = PACES[index(rate * 10, PACES.length - 1)];
      readout.cells = boundAndPace;
    },
    tether: (left) => TETHER[index(left, TETHER.length - 1)],
    send() {
      fed = true;
      ctx.events.emit('ui:readout', readout);
    },
    clear() {
      if (!fed) return;
      fed = false;
      ctx.events.emit('ui:readout', none);
    },
    get title() {
      return readout.title;
    },
    get note() {
      return readout.note;
    },
    get said() {
      return readout.say;
    },
  };
}

/** Inline icons: 24 px grid, drawn with the current text colour. Static, trusted markup. */
import { PALETTE } from '../config';

const stroke = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

const solid = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${body}</svg>`;

const SPEAKER = '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4H4z"/>';

export const ICONS = {
  soundOn: stroke(`${SPEAKER}<path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.2 6.5a7.8 7.8 0 0 1 0 11"/>`),
  soundOff: stroke(`${SPEAKER}<path d="m16 9.5 5 5m0-5-5 5"/>`),
  map: stroke('<path d="M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2v-13z"/><path d="M9 4.5v13M15 6.5v13"/>'),
  help: stroke(
    '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.7a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 1.9"/><path d="M12 16.7v.1"/>',
  ),
  close: stroke('<path d="m6 6 12 12M18 6 6 18"/>'),
  external: stroke('<path d="M8 16 16 8M9.5 8H16v6.5"/>'),
  arrow: stroke('<path d="M5 12h14m-5.5-5.5L19 12l-5.5 5.5"/>'),
  play: solid('<path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l10.9-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z"/>'),
  recall: stroke('<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7"/><path d="M19.6 4.3v4.4h-4.4"/>'),
  page: stroke('<path d="M7 3.5h7l4 4v13H7v-17z"/><path d="M14 3.5v4h4M9.8 12h5.4M9.8 15.5h5.4"/>'),
  world: stroke('<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>'),
  travel: stroke('<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3.2m0 11.6V21M3 12h3.2m11.6 0H21"/>'),
  medal: stroke('<circle cx="12" cy="14.5" r="5"/><path d="m8.6 10.8-3-6.3h4.2l2.2 4.2 2.2-4.2h4.2l-3 6.3"/>'),
  info: stroke('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.1"/>'),
  signal: stroke('<path d="M12 20v-7"/><path d="M8.5 9.5a5 5 0 0 1 7 0"/><path d="M5.5 6.5a9.2 9.2 0 0 1 13 0"/><path d="M4 20h16"/>'),
  lock: stroke('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><path d="M12 14.4v1.8"/>'),
  rocket: stroke(
    '<path d="M12 3c2.6 2.3 3.8 5.2 3.8 8.4V16H8.2v-4.6C8.2 8.2 9.4 5.3 12 3z"/><path d="M8.2 12.5 5.5 15v3.5l2.7-1.3M15.8 12.5l2.7 2.5v3.5l-2.7-1.3"/><circle cx="12" cy="9.6" r="1.4"/><path d="M10.6 19v2M13.4 19v2"/>',
  ),
  check: stroke('<path d="m5.5 12.5 4.2 4.2 8.8-9.4"/>'),
  alert: stroke('<path d="M12 4.2 20.5 19h-17L12 4.2z"/><path d="M12 10v4.2M12 16.7v.1"/>'),
  previous: stroke('<path d="m14.5 6-6 6 6 6"/>'),
  next: stroke('<path d="m9.5 6 6 6-6 6"/>'),
  /** Worlds on a string: the picker. */
  worlds: stroke('<path d="M3 12h18"/><circle cx="7" cy="12" r="2.2" fill="currentColor" stroke="none"/><circle cx="13.5" cy="12" r="3.4"/><circle cx="19.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>'),
  skip: solid('<path d="M4.5 6.2v11.6a.5.5 0 0 0 .8.4l7.2-5.3v4.9a.5.5 0 0 0 .8.4l7.4-5.8a.5.5 0 0 0 0-.8l-7.4-5.8a.5.5 0 0 0-.8.4v4.9L5.3 5.8a.5.5 0 0 0-.8.4z"/>'),
  /** Photo mode: a camera body with its viewfinder hump and a round lens. */
  camera: stroke(
    '<path d="M4.5 8h3l1.6-2.2h5.8L16.5 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.3" r="3.2"/>',
  ),
  /** The cockpit view: the rover's head on its mast, two eyes. */
  view: stroke('<rect x="4.5" y="6.5" width="15" height="8" rx="2.5"/><circle cx="9" cy="10.5" r="1.5"/><circle cx="15" cy="10.5" r="1.5"/><path d="M12 14.5v4M8.5 18.5h7"/>'),
  /** The passport: a booklet with a round stamp on its cover and a line for the name. */
  passport: stroke('<rect x="5.5" y="3.5" width="13" height="17" rx="2.2"/><circle cx="12" cy="10.2" r="3.1"/><path d="M9.2 16.6h5.6"/>'),
  /** The mark: a small moon with a signal-orange beacon. Palette colours, not currentColor. */
  mark: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="13" r="8" fill="${PALETTE.ground}"/><circle cx="8" cy="10.5" r="2" fill="${PALETTE.groundDark}"/><circle cx="13.5" cy="16" r="2.8" fill="${PALETTE.groundDark}"/><circle cx="19.5" cy="4.5" r="2.5" fill="${PALETTE.accent}"/></svg>`,
} as const;

export type IconName = keyof typeof ICONS;

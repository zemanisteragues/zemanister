/**
 * How this world says a length of time: the dive's two totals, the stopwatch and the years of
 * the tesseract's readout, and the line a rover is told when it is back on the station after
 * a fall. Words and numbers only; nothing here keeps time.
 *
 * THE RULE the last three follow is `INSIDE_RATE` (layout.ts): inside the horizon one second
 * is one year outside. A visitor can check it on the screen, where the seconds and the years
 * tick together, so everything said about a stay says the same: whole seconds in here, as many
 * whole years out there. A year is 365 days; nothing here knows a calendar.
 */
import { INSIDE_RATE } from './layout';

/** Seconds in a day, and days in what is called a year here. */
const DAY = 86_400;
const YEAR = 365;

const two = (n: number): string => String(n).padStart(2, '0');
/** A whole number with a comma at every thousand: "34", "1,204", "86,400". */
const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** "14 s", "3 min 05 s", and from an hour "1 h 04 min". */
export function span(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(whole / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${two(minutes % 60)} min`;
  return minutes > 0 ? `${minutes} min ${two(whole - minutes * 60)} s` : `${whole} s`;
}

/** A stopwatch's face for whole seconds: "0:07", "4:07", "1:04:07". */
export function stopwatch(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const rest = two(whole % 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** Whole years gone by outside after `seconds` inside. */
export function yearsOutside(seconds: number): number {
  return Math.floor((Math.max(0, seconds) * INSIDE_RATE) / (DAY * YEAR));
}

/** Years as the readout has room for them: "34 y", and from a thousand on "1,204 y". */
export function yearsShort(years: number): string {
  return `${grouped(Math.max(0, Math.floor(years)))} y`;
}

/** Years in words: "34 years" ("1 year", "0 years"), and from a thousand on "1,204 years". */
export function yearsLong(years: number): string {
  const whole = Math.max(0, Math.floor(years));
  return `${grouped(whole)} ${whole === 1 ? 'year' : 'years'}`;
}

/** The day of the year outside, "0 d" … "364 d": a table, so that reading it every tenth of a second makes no string. */
const DAYS: readonly string[] = Array.from({ length: YEAR }, (_, day) => `${day} d`);
/**
 * Which day of its year the clock outside stands at after `seconds` inside. The seconds
 * outside are taken to the nearest whole one first: a stay counted in tenths is not held
 * exactly (8.2 is a hair under 8.2), and on a tenth where a day begins that hair would read as
 * the day before: day 72 of the year, where it is day 73. Reckoned, not driven.
 */
export function dayOutside(seconds: number): string {
  return DAYS[Math.floor(Math.round(Math.max(0, seconds) * INSIDE_RATE) / DAY) % YEAR];
}

/**
 * What a rover is told on the station after `seconds` inside: "You were gone 34 seconds. Out
 * here: 34 years.", and from a minute on "You were gone 3 min 05 s. Out here: 185 years."
 * Whole seconds (never fewer than one) and as many years as the rule gives them. It is kept
 * short, under 60 characters after any stay of up to a day in here (the longest of those is
 * 50: "You were gone 23 h 59 min. Out here: 86,399 years."; reckoned, not driven): the finale
 * may take the HUD 4.6 s after the rover stands on the station (finale.ts), and the line must
 * have been read.
 */
export function returnLine(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds));
  const gone = whole < 60 ? `${whole} ${whole === 1 ? 'second' : 'seconds'}` : span(whole);
  return `You were gone ${gone}. Out here: ${yearsLong(yearsOutside(whole))}.`;
}

/** What a screen reader is told at each whole minute inside: "3 minutes in here. 180 years outside." */
export function minuteLine(minutes: number): string {
  const whole = Math.max(1, Math.floor(minutes));
  return `${whole} ${whole === 1 ? 'minute' : 'minutes'} in here. ${yearsLong(yearsOutside(whole * 60))} outside.`;
}

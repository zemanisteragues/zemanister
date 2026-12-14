/**
 * The loose shelf's code: dots and dashes, the alphabet in them, the one word the shelf may
 * spell, and how a code is put into words and onto a line of the HUD. Pure: no three, no
 * engine, nothing that is drawn (message.ts is the part; layout.ts lays the word on the shelf).
 *
 * THE WORD IS THE OWNER'S, AND ONE STRING IS EVER TRIED: `content.site.worldName`, the name they
 * gave the site. It is taken if, in capitals, it is 2 to 12 letters A to Z with no space, and
 * fits the shelf (the caller's test: layout.ts knows the shelf). If it does not, the shelf
 * spells NOTHING: no other field of the content is reached for, so no word is ever written in
 * the shelves that the owner did not choose for it. Not their name (a name spelled by an unseen
 * hand in a bookcase is the film's story, and tesseract.ts keeps that out), not their initials
 * (the same rule names them), not a stand-in.
 *
 * NOTHING OF THE FILM'S: the alphabet below is the international code, which is nobody's; no
 * word, line or second code of the film is here, and "Morse" is said nowhere on screen (the
 * chart is headed "Dots and dashes").
 *
 * RULES IT KEEPS: no string is made per frame (message.ts makes every line it shows once, at
 * build, from `said` and `drawn`); nothing here can throw.
 *
 * DEBUG: none of its own. What it decided is `debug.message.word`, `.from` and `.why` of the
 * tesseract's system; a refused word is named once in the console by message.ts.
 */
import type { PortfolioContent } from '../../../../../content';

/** The alphabet, A to Z: '.' a dot, '-' a dash. */
const CODE: Readonly<Record<string, string>> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
};

/** Every letter there is a code for, in order: what the chart prints. */
export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The fewest and the most letters a word may have. */
const LETTERS = { least: 2, most: 12 } as const;

/** A letter's code as '.' and '-', or '' for anything that is not a capital A to Z. */
export function codeOf(letter: string): string {
  return CODE[letter] ?? '';
}

/** What `spell` found: the word in capitals and which string of the content it is, or no word and why. */
export type Spelled = { readonly word: string; readonly from: 'site.worldName' } | { readonly word: null; readonly reason: string };

/**
 * The word the shelf spells: the site's name in capitals, if it can be spelled (see the
 * header). `fits`: does a word of these letters fit the shelf. One string is tried.
 */
export function spell(content: PortfolioContent, fits: (word: string) => boolean): Spelled {
  const name = content.site.worldName;
  if (/\s/.test(name)) return { word: null, reason: 'has a space' };
  const word = name.toUpperCase();
  if (word.length < LETTERS.least || word.length > LETTERS.most) return { word: null, reason: `${word.length} ${word.length === 1 ? 'letter' : 'letters'}` };
  for (const letter of word) {
    if (codeOf(letter) === '') return { word: null, reason: 'has a character that is not a letter A to Z' };
  }
  if (!fits(word)) return { word: null, reason: 'does not fit the shelf' };
  return { word, from: 'site.worldName' };
}

/** A code in words, as a screen reader is told it: "dash dash dot dot". */
export function said(code: string): string {
  let out = '';
  for (const mark of code) out += `${out === '' ? '' : ' '}${mark === '-' ? 'dash' : 'dot'}`;
  return out;
}

/** A code as the chart draws it, for a line of the HUD: "– [–] · ·", with element `at` in brackets (-1: none is). */
export function drawn(code: string, at: number): string {
  let out = '';
  for (let i = 0; i < code.length; i++) {
    const mark = code[i] === '-' ? '–' : '·';
    out += `${i === 0 ? '' : ' '}${i === at ? `[${mark}]` : mark}`;
  }
  return out;
}

/** How long an element sounds, in units of the code's time: a dash is three dots. */
export const unitsOf = (mark: string): number => (mark === '-' ? 3 : 1);
/** The silence between two elements of a letter, and between two letters, in the same units. */
export const PAUSE = { element: 1, letter: 3 } as const;

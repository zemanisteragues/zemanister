/**
 * The words and the small picture of a world: what the UI says and draws for it before (and
 * without) its code being loaded. Also the type of text that may be written from the content.
 *
 * OWNER: the UI subsystem (src/ui) owns these types and the moon's and Mars's values.
 *
 * Pure data: importable where there is no WebGL (the written page view is the fallback when
 * the 3D world cannot start).
 */
import type { Chapter, PortfolioContent } from '../content';
import type { CardData } from '../types';
import type { WorldId } from './ids';

/**
 * Text that may be written from the content file, so it stays true when that changes. A
 * function here must be pure and must not touch anything but its argument.
 */
export type Copy = string | ((content: PortfolioContent) => string);

/** Resolve a `Copy`. */
export function copyText(text: Copy, content: PortfolioContent): string {
  return typeof text === 'string' ? text : text(content);
}

/* ---------------------------------------------------------------- chapters
 *
 * THE AGREEMENT between the content, the UI and every world's pack, in one place.
 *
 *  - Each world carries one chapter about the owner: `content.chapters[worldId]` (see `Chapter`
 *    in content.ts). The black hole's is the Now page: `content.now`, with `chapters.blackhole`
 *    holding only its title.
 *  - IN THE WORLD, a world's pack stands the chapter at its landing place as short cards and
 *    boards beside the world's own activity. It takes them from `chapterCards` (the black hole
 *    from `nowCards`) and shows them as it likes (an interactable's `card`, a board): it never
 *    writes a word about the owner itself, and it shows every card it is given.
 *  - IN THE UI, the page view prints each world's chapter (title, intro, cards) and heads the
 *    page with the Now block; the world picker shows the chapter's `title` as the world's
 *    chapter line, beside the world's own `tagline`.
 *  - A PLACEHOLDER (`chapter.placeholder`, `now.placeholder`) is marked the same way
 *    everywhere: the word PLACEHOLDER_LABEL stands with it (it leads every card's kicker; the
 *    page view and the picker print it as a tag). Nothing is ever filled in for the owner.
 */

/** The word that marks a chapter or a Now page the owner has not written yet, wherever it is shown. */
export const PLACEHOLDER_LABEL = 'Placeholder';

/** One world's chapter. */
export function chapterOf(content: PortfolioContent, world: WorldId): Chapter {
  return content.chapters[world];
}

const marked = (kicker: string, placeholder: boolean): string => (placeholder ? `${PLACEHOLDER_LABEL} · ${kicker}` : kicker);

/**
 * A world's chapter as the cards its pack stands at the landing place: first one for the
 * chapter itself (its title and intro), then one per card of the chapter, each with its link
 * if it has one. A placeholder's cards carry PLACEHOLDER_LABEL in their kicker. A new array
 * of new objects on every call: a pack may add its `accent`.
 */
export function chapterCards(content: PortfolioContent, world: WorldId): CardData[] {
  const chapter = content.chapters[world];
  const cards: CardData[] = [{ kicker: marked(chapter.guide ? 'Guide' : 'Chapter', chapter.placeholder), title: chapter.title, body: chapter.intro }];
  for (const card of chapter.cards) {
    cards.push({
      kicker: marked(chapter.title, chapter.placeholder),
      title: card.title,
      body: card.body,
      ...(card.link ? { links: [{ label: card.link.label, href: card.link.href }] } : {}),
    });
  }
  return cards;
}

/**
 * The Now page as cards, for the black hole's panels and for anything else that shows it:
 * `content.now.cards` in order, the last one carrying the one link out. (The headline, the
 * summary, `updated` and `center` are read from `content.now` directly: the gate sign, the
 * line shown when falling in.) A stand-in's cards carry PLACEHOLDER_LABEL in their kicker.
 */
export function nowCards(content: PortfolioContent): CardData[] {
  const now = content.now;
  return now.cards.map((card, index) => ({
    kicker: marked(card.kicker, now.placeholder),
    title: card.title,
    body: card.body,
    ...(now.link && index === now.cards.length - 1 ? { links: [{ label: now.link.label, href: now.link.href }] } : {}),
  }));
}

/**
 * A world's small picture: an inline SVG the UI draws from these few shapes, from a 26 px chip
 * up to the chooser's large one. Colours are '#rrggbb'. The body the sky shows from space
 * (`WorldDef.sky.space`) should use the same colours.
 */
export interface WorldGlyph {
  /** Lit side and shaded side. */
  base: string;
  shade: string;
  /** Cloud bands, top to bottom (gas giants). */
  bands?: readonly string[];
  /** Flat patches (continents, caps, a heart, craters) as polygons in unit-disc coordinates: x right, y down, both -1 … 1. */
  patches?: readonly { color: string; points: readonly (readonly [number, number])[] }[];
  /** A ring: radii in body radii, tilt of the ring plane in degrees (0 edge-on, 90 face-on). */
  ring?: { inner: number; outer: number; tilt: number; color: string };
  /** The black hole: a dark disc with a bright ring instead of a lit body. */
  hole?: { glow: string };
  /** A ring habitat: a tilted band and nothing in the middle. */
  wheel?: { rim: string; land: string; tilt: number };
}

/** One world's words block. (Its display name with article, 'The Moon', is `WorldDef.name`.) */
export interface WorldWords {
  /** On a button: 'Moon', 'Black hole'. */
  short: string;
  /** In the middle of a sentence: 'the Moon', 'Mars', 'the black hole'. */
  inSentence: string;
  /** With its preposition: 'on the Moon', "on Saturn's rings", 'at the black hole'. */
  where: string;
  /**
   * One line on the WORLD itself (the place, what there is to do), for the world picker and
   * the page view. Not the chapter: the picker shows the chapter's title as a second line
   * (see the agreement above). The black hole's is the owner's own: `content.now.headline`.
   */
  tagline: Copy;
  /** Colour of its chips, tiles and headings, '#rrggbb'. */
  accent: string;
  glyph: WorldGlyph;
  /** A short label on its bead in the picker: 'NOW' on the black hole. */
  badge?: string;
}

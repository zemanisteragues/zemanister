/**
 * A world's small picture, drawn from its `WorldGlyph` as inline SVG in the site's flat style:
 * a lit disc with a shaded side, optional cloud bands and flat patches, a ring passing behind
 * and in front, a dark disc with a bright rim for the black hole, or, for the ring habitat, a
 * tilted band with nothing in the middle. One function serves every size, from a chip to the
 * chooser's large one.
 *
 * The body always fills the box; a ring reaches beyond it (the SVG does not clip), so every
 * body in a row is the same size whatever stands round it. (The ring habitat IS its band: the
 * band's outer edge is the box's.)
 */
import type { WorldGlyph } from '../types';

const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK = '#8a88a0';

/** Only a well-formed colour may reach the markup. */
function hex(value: string | undefined): string {
  return value !== undefined && HEX.test(value) ? value : FALLBACK;
}

const round = (value: number): string => String(Math.round(value * 1000) / 1000);

let serial = 0;

/** Both halves of an ellipse-shaped band: the far half is drawn behind the body, the near half over it. */
function ringHalf(inner: number, outer: number, squash: number, near: boolean, color: string, opacity: number): string {
  const sweepOut = near ? 0 : 1;
  const sweepIn = near ? 1 : 0;
  const d =
    `M${round(-outer)} 0A${round(outer)} ${round(outer * squash)} 0 0 ${sweepOut} ${round(outer)} 0` +
    `L${round(inner)} 0A${round(inner)} ${round(inner * squash)} 0 0 ${sweepIn} ${round(-inner)} 0Z`;
  return `<path d="${d}" fill="${color}" opacity="${opacity}"/>`;
}

/** How flat a plane tilted `tilt` degrees to the eye is drawn (0 edge-on, 90 face-on): never so flat that it is lost. */
const squashOf = (tilt: number): number => Math.max(0.06, Math.sin((Math.min(Math.max(tilt, 0), 90) * Math.PI) / 180));

/** The inner edge of a ring habitat's band, in the box's radii: the band is a third of the way in. */
const WHEEL_INNER = 0.66;

const frame = (parts: readonly string[]): string => `<svg viewBox="-1.06 -1.06 2.12 2.12" aria-hidden="true" focusable="false">${parts.join('')}</svg>`;

/** Static, trusted markup: colours are checked and every number is one of ours. */
export function planetSvg(glyph: WorldGlyph): string {
  const wheel = glyph.wheel;
  if (wheel) {
    // A ring habitat is no disc: a tilted band and nothing in the middle. Its far half shows the land on its inner face, its near
    // half the hull, and a thin bright edge runs round the opening: the line of light on its rims, in the glyph's lit colour (`base`).
    const tip = squashOf(wheel.tilt);
    return frame([
      ringHalf(WHEEL_INNER, 1, tip, false, hex(wheel.land), 1),
      ringHalf(WHEEL_INNER, 1, tip, true, hex(wheel.rim), 1),
      `<ellipse rx="${WHEEL_INNER}" ry="${round(WHEEL_INNER * tip)}" fill="none" stroke="${hex(glyph.base)}" stroke-width="0.08"/>`,
    ]);
  }
  const id = `glyph-${++serial}`;
  const parts: string[] = [];
  const ring = glyph.ring;
  const squash = ring ? squashOf(ring.tilt) : 0;
  const ringColor = ring ? hex(ring.color) : '';
  const inner = ring ? Math.max(1.02, Math.min(ring.inner, ring.outer)) : 0;
  const outer = ring ? Math.max(inner + 0.05, ring.outer) : 0;

  parts.push(`<defs><clipPath id="${id}"><circle r="1"/></clipPath></defs>`);
  if (ring) parts.push(ringHalf(inner, outer, squash, false, ringColor, glyph.hole ? 0.75 : 0.6));

  if (glyph.hole) {
    // Nothing is lit: a dark disc, and the light bent round its edge.
    parts.push(`<circle r="1" fill="${hex(glyph.base)}"/>`);
    parts.push(`<circle r="1.03" fill="none" stroke="${hex(glyph.hole.glow)}" stroke-width="0.1"/>`);
  } else {
    parts.push(`<g clip-path="url(#${id})">`);
    parts.push(`<rect x="-1" y="-1" width="2" height="2" fill="${hex(glyph.base)}"/>`);
    const bands = glyph.bands ?? [];
    bands.forEach((color, index) => {
      const top = -1 + (2 * index) / bands.length;
      parts.push(`<rect x="-1" y="${round(top)}" width="2" height="${round(2 / bands.length + 0.01)}" fill="${hex(color)}"/>`);
    });
    for (const patch of glyph.patches ?? []) {
      if (patch.points.length < 3) continue;
      const points = patch.points.map(([x, y]) => `${round(x)},${round(y)}`).join(' ');
      parts.push(`<polygon points="${points}" fill="${hex(patch.color)}"/>`);
    }
    // The side away from the light: what is left of the disc outside a circle set towards the sun.
    parts.push(
      `<path d="M-2-2H2V2H-2ZM0.7-0.26A1.04 1.04 0 1 0-1.38-0.26A1.04 1.04 0 1 0 0.7-0.26Z" fill-rule="evenodd" fill="${hex(glyph.shade)}" opacity="0.72"/>`,
    );
    parts.push('</g>');
  }

  if (ring) parts.push(ringHalf(inner, outer, squash, true, ringColor, glyph.hole ? 1 : 0.92));
  return frame(parts);
}

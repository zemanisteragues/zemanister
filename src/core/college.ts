/**
 * The college link. `?for=college` (the fragment `#college` says the same) marks the visitor as
 * an admissions reader: the visit starts on Ceres, at the Commons, instead of on the home world;
 * the rocket stands there, built, so the reader can fly on; the interface greets with a welcome
 * of its own, and its page view leads with the application (both in ui/college.ts).
 *
 * The link is the whole of it. There is no setting and nothing is stored: a visit without the
 * parameter is an ordinary one, and the way back to this one is the link.
 *
 * It is read once, at boot: `adoptCollegeLink` writes what the address says into the game's
 * parameters, and from then on whoever has the game asks `isCollegeVisit(ctx.params)`.
 */
import { ROCKET } from '../config';
import type { ZoneId } from '../types';

const PARAM = 'for';
const VALUE = 'college';

/** Where an admissions reader's visit starts: the landing place of Ceres. */
export const COLLEGE_ZONE: ZoneId = 'commons';

/**
 * The address asks for the college visit. For where there is no game to ask: the page view
 * standing in for a 3D world that could not start.
 */
export function isCollegeLink(address: Pick<Location, 'search' | 'hash'> = window.location): boolean {
  if (new URLSearchParams(address.search).get(PARAM)?.toLowerCase() === VALUE) return true;
  return address.hash.replace(/^#/, '').toLowerCase() === VALUE;
}

/**
 * Boot: take the college link into the parameters the game is created with. True on that link.
 *
 * Both spellings become `for=college`, so there is one thing to ask afterwards. And the visit
 * starts with every section of the rocket stacked, unless the address says otherwise: the
 * flight reads `rocket` as the count a visit starts with, which it never writes back, and a
 * built rocket follows the rover to the pad of the world it is put on. An unbuilt one would
 * stay on the home world and leave the reader on Ceres with an empty pad.
 */
export function adoptCollegeLink(params: URLSearchParams): boolean {
  if (params.get(PARAM)?.toLowerCase() !== VALUE && !isCollegeLink()) return false;
  params.set(PARAM, VALUE);
  if (!params.has('rocket')) params.set('rocket', String(ROCKET.stages.length));
  return true;
}

/** This visit came by the college link (`params` are the game's: `ctx.params`). */
export function isCollegeVisit(params: URLSearchParams): boolean {
  return params.get(PARAM) === VALUE;
}

/** The link itself, to hand on: this site's address with the parameter and nothing else. */
export function collegeUrl(): string {
  return `${window.location.origin}${window.location.pathname}?${PARAM}=${VALUE}`;
}

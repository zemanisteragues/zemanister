/**
 * The law of the lens: how far the light that passes the black hole is turned towards it. One
 * table (`LENS`), its arithmetic in TypeScript (`lensBend`, `lensKeep`, `lensPast`) and the same
 * arithmetic as GLSL (`LENS_PARS`), written out from the same numbers. Three things turn a ray by it and
 * must agree to the pixel: the disc's own shader, which gives up the ground the lens redraws
 * (disc.ts, `lensTakes`), the sheet that redraws it (sheet.ts), and the checks (lens.ts,
 * `debug.trace`). So none of them holds a number of its own.
 *
 * THE MODEL is the one the hole seen from space is drawn by (src/world/sky/bodies/hole.ts),
 * and its numbers are that shader's, kept the same by hand: light is bent ONCE, where its ray
 * comes closest to the hole, and runs straight before and after. A ray that passes the hole's
 * middle at `pass` shadow radii (the shadow is the hole's own sphere, 30 m) is turned towards
 * the middle by
 *
 *     weak / pass  +  strong / pass^power      radians
 *
 * The first term is the long reach of any lens. The second is the wrap close to the shadow: it
 * is what folds the far side of the disc up over the top of the hole. Turned so, a ray that
 * went over the hole comes down on the disc behind it. In radians: 2.02 at the shadow's edge,
 * 1.73 at 1.04 radii (where the thin ring is drawn), 1.06 at 1.2, 0.62 at 1.5, 0.40 at 2 and
 * 0.33 at 2.4. `most` caps it, and binds only if `weak + strong` is ever raised past it.
 *
 * FOUR GATES, each smooth, each there because one bend is a model and not the thing:
 *   fade     the bend is whole to `fadeFrom` radii and nothing from `fadeTo` on: beyond that the
 *            world is drawn as it stands, and the two pictures meet with no bend left between
 *            them (0.13 rad at 3 radii, 0.004 at 3.5).
 *   facing   `along / distance`: the cosine of the angle between the ray and the line to the
 *            hole. Nothing bends that is looked at sideways: one bend where the ray comes
 *            closest says nothing true about ground that lies beside the eye. Reckoned: only
 *            an eye within 115 m of the hole's middle has a ray that passes inside the fade
 *            with a cosine under 0.35, and only within 77 m one that passes inside `fadeFrom`.
 *            So from the station and down the pier it is 1 wherever anything is bent, and it
 *            bites on the inner disc alone.
 *   keep     the ground within `near` metres of the rover is never bent, and from `far` on it
 *            is: the rover's own ground is drawn where the wheels are.
 *   past     how far round the hole the ray has come when it meets the ground: the sine of the
 *            angle, seen from the hole's middle, between where the ray passed closest and where,
 *            unbent, it comes down on the disc's plane (`beyond / hypot(beyond, off)`). Light is
 *            not turned in one place but all the way past the hole, and of the turning that
 *            follows its closest approach this is the share it has done by then. So ground that
 *            lies just beyond where the ray passes closest is hardly bent at all, and the far
 *            side of the disc, which the lens draws, joins the near side, which is drawn as it
 *            stands, with no corner between them. Without it every ring of the disc turned a
 *            corner where it crossed from the one to the other: seen from above, a kink to the
 *            left and right of the hole, and from 40 m up a fold. A ray that never comes down
 *            has all of its bend, and that is every ray of the arch seen from the decks (it
 *            looks UP over the hole): from the pier the arch is what it was, and only a strip a
 *            degree deep under the horizon, at the arch's two feet, is turned less (beside the
 *            hole at 1.2 radii: 0.23 at the hole's own level, 0.83 half a degree higher, 0.97 a
 *            degree higher). From 150 m up and 120 m out it is 0.77 straight over the hole at
 *            1.25 radii and 0.19 beside it: the far side is lifted less than one bend alone
 *            would lift it, as it is for an eye that looks down on a disc. Reckoned, not driven.
 *
 * The rest of the table is the sheet's: the thin ring of light that has been all the way
 * round, how much dimmer the disc's underside is, how much the arch is lifted over the disc's
 * own level so that it glows, and how far past `fadeTo` the sheet is drawn (`cover`), so that
 * its edge lies where it draws nothing.
 *
 * RULES IT KEEPS. Pure: no three, no state, nothing allocated. `LENS_PARS` reads one uniform it
 * does not declare, `uRover` (x, z, and a third number it ignores): the disc's own, which both
 * shaders that include it already have (`DISC_LIGHT` in disc.ts declares it, and must come
 * first).
 *
 * DEBUG: `__zemanister.systems['blackhole:lens'].debug.law` is this table, `.bend(pass)` this law.
 */
import { CX, CZ, HOLE_RADIUS } from '../layout';

export const LENS = {
  weak: 0.77, strong: 1.25, power: 6, most: 2.6, // the from-space body's bend (sky/bodies/hole.ts), kept the same by hand
  fadeFrom: 2.4, fadeTo: 3.6, // shadow radii: nothing bends beyond
  facing: [0.05, 0.35], // along / distance: nothing bends that is looked at sideways
  near: 10, far: 26, // metres from the rover: its own ground is not bent
  ring: { thin: 0.022, perRadius: 0.006, off: 1.8 },
  under: 0.6, lift: 1.3, liftOver: 40, cover: 1.03,
} as const;

/** GLSL's `smoothstep`. */
function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/**
 * Radians a ray is turned towards the hole's middle that passes it at `pass` shadow radii.
 * `facing`: the cosine of the angle between the ray and the line to the hole (1: straight at
 * it). `keep`: `lensKeep` of the ground the unbent ray meets (1: none of it is the rover's).
 * `past`: `lensPast` of that ground (1: the ray never comes down).
 */
export function lensBend(pass: number, facing = 1, keep = 1, past = 1): number {
  const p = Math.max(pass, 1);
  return (
    Math.min(LENS.most, LENS.weak / p + LENS.strong / Math.pow(p, LENS.power)) *
    (1 - smoothstep(LENS.fadeFrom, LENS.fadeTo, pass)) *
    smoothstep(LENS.facing[0], LENS.facing[1], facing) *
    keep *
    past
  );
}

/**
 * How much of its bend a ray has that, unbent, meets the ground `beyond` metres past where it
 * comes closest to the hole, `off` metres from the hole's middle: nothing where the ground lies
 * at the closest approach itself, all of it far beyond. (A ray that never comes down, or that
 * went under the disc's plane before it came closest, is not asked: it has all of its bend.)
 */
export function lensPast(beyond: number, off: number): number {
  return beyond <= 0 ? 0 : beyond / Math.max(Math.hypot(beyond, off), 1e-4);
}

/** How much of the bend the ground at (x, z) takes with the rover at (roverX, roverZ): 0 within `near` metres of it, 1 from `far`. */
export function lensKeep(x: number, z: number, roverX: number, roverZ: number): number {
  return smoothstep(LENS.near, LENS.far, Math.hypot(x - roverX, z - roverZ));
}

/** A number as a GLSL float: with a point, whatever it is. */
export function glsl(n: number): string {
  return Number.isInteger(n) ? `${n}.0` : String(n);
}

/** Where the hole is and how large its shadow, for a shader that needs no more of the law (the sheet's vertex stage). */
export const LENS_PLACE = /* glsl */ `
const vec3 LENS_HOLE = vec3( ${glsl(CX)}, 0.0, ${glsl(CZ)} );
const float LENS_RADIUS = ${glsl(HOLE_RADIUS)};
`;

/**
 * The law, for a fragment shader: `LENS_HOLE`, `LENS_RADIUS`, `lensBend(pass, facing)`,
 * `lensKeep(ground, rover)`, `lensPast(beyond, off)` and `lensTakes(world)`. Include it after
 * the declaration of `uniform vec3 uRover` (see the header).
 */
export const LENS_PARS = /* glsl */ `
${LENS_PLACE}
// Radians a ray is turned towards the hole's middle that passes it at pass shadow radii; facing is the cosine of the angle between the ray and the line to the hole.
float lensBend( float pass, float facing ) {
	float p = max( pass, 1.0 );
	return min( ${glsl(LENS.most)}, ${glsl(LENS.weak)} / p + ${glsl(LENS.strong)} / pow( p, ${glsl(LENS.power)} ) )
		* ( 1.0 - smoothstep( ${glsl(LENS.fadeFrom)}, ${glsl(LENS.fadeTo)}, pass ) )
		* smoothstep( ${glsl(LENS.facing[0])}, ${glsl(LENS.facing[1])}, facing );
}
// How much of the bend the ground at ground (x, z) takes with the rover at rover: none of the rover's own.
float lensKeep( vec2 ground, vec2 rover ) {
	return smoothstep( ${glsl(LENS.near)}, ${glsl(LENS.far)}, distance( ground, rover ) );
}
// How much of its bend a ray has that, unbent, meets the ground beyond metres (more than none) past where it comes closest to the hole, off metres from the hole's middle.
float lensPast( float beyond, float off ) {
	return beyond / max( length( vec2( beyond, off ) ), 1e-4 );
}
// The lens redraws this point of the disc's plane, so the disc's own mesh gives it up: it lies
// beyond where the eye's ray to it comes closest to the hole, and that ray is bent. (Just beyond,
// lensPast leaves next to nothing of the bend: the sheet draws the point all but where it lies.)
bool lensTakes( vec3 world ) {
	vec3 to = world - cameraPosition;
	float range = max( length( to ), 1e-4 );
	vec3 ray = to / range;
	vec3 hole = LENS_HOLE - cameraPosition;
	float along = dot( hole, ray );
	if ( along <= 0.0 || range <= along ) return false;
	float pass = length( hole - ray * along ) / LENS_RADIUS;
	return lensBend( pass, along / max( length( hole ), 1e-4 ) ) * lensKeep( world.xz, uRover.xy ) > 0.0;
}
`;

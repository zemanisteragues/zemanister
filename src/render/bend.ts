/**
 * The bend: every vertex of the world is drawn lower than it stands, so that a world that ends
 * in its own curve looks like a small planet from wherever the rover is. What is bent, by how
 * much and why is written down once, in src/contract/edge.ts; this is the shader side of it.
 *
 * ONE UNIFORM, EVERY PROGRAM. `zemanisterBend` is six vec4s in one Float32Array that never
 * changes identity:
 *
 *   [0]  rover x, rover z, weight (0 … 1), far slope (drop per metre beyond EDGE.hinge from the rover)
 *   [1]  world centre x, centre z, radius, fall     (fall 0: this world has no such edge)
 *   [2]  the lean's axis x, axis z, inner radius, gain (LEAN.gain x strength; 0: nothing leans)
 *   [3]  the rover's x, y, z, and the height above which things lean
 *   [4]  the surge's phase, its depth for things, its depth for plants, unused
 *   [5]  the ring's centre z, its radius (0: nothing is rolled), its floor's y, the level column's half-width
 *
 * THE LEAN rides in the same place. On a world that has claimed one (src/core/lean.ts) every
 * vertex is also drawn nearer an axis than it stands, along the ground, the more the higher
 * it is: what that is for and how far it goes is written down in src/contract/lean.ts. Like
 * the bend it moves the projected position and nothing else. A sprite is moved whole, by the
 * lean at its centre. The distance programs are given nothing and the depth programs nothing
 * of the lean, so a shadow is cast by the world as it stands: upright.
 *
 * THE ROLL rides there too. A ring (src/contract/ring.ts) is a level strip, long along z, and
 * slot 5 rolls the picture of it round an axis that runs east-west, the radius above the
 * roll's centre: a vertex `s` metres along the strip from the centre and `h` over the floor is
 * drawn at the angle `s / radius`, `radius - h` from the axis. On the floor no length changes.
 * The strip is exactly two pi radii long, so a vertex and its image one length on are drawn at
 * the same point: the far side closes by arithmetic, and a rover carried one length changes
 * nothing. Within the level column round the centre nothing is rolled, at any height; it is
 * whole from four times that half-width. The numbers are written by src/core/ring.ts alone,
 * every frame, zero unless a ring is on show.
 *
 * THE UNROLL goes with it, because light, shadow, fog and the eye's direction are reckoned
 * where a thing STANDS, and on a ring a thing drawn beside the rover may stand one length off:
 *  - `project_vertex` first moves `mvPosition` by whole lengths to its image nearest the
 *    roll's centre, so the fog depth and the view position are those of the strip unrolled
 *    round the rover, and only then is the picture rolled;
 *  - a flat-shaded face takes its facet normal from the position as it STANDS, not from that
 *    image: `project_vertex` keeps it first in a varying of its own (`zemanisterStood`) and
 *    `normal_fragment_begin` reads that in place of the view position, because unrolled, a
 *    face across the cut at the antipode has vertices one length apart and its facet turns over;
 *  - `worldpos_vertex` moves `worldPosition` to the same image: the shadow lookup's;
 *  - the shadow pass draws the casters at that image: the `depth` type reads a second array,
 *    `BEND_SHADOW`, zero but for slot 5's centre z and MINUS the radius, which says "unroll,
 *    do not roll". The shadow map is then the strip unrolled round the rover;
 *  - the seam of that reckoning is at the antipode, overhead, where no shadow box reaches, and
 *    it moves with the rover instead of jumping at a carry;
 *  - with the radius 0 each of these hands back what it was given, bit for bit, and
 *    `zemanisterStood` holds what the view position holds;
 *  - if three's chunks are not shaped as expected (`worldpos_vertex`, `normal_fragment_begin`
 *    with the two `normal_pars` chunks, the `depth` type) the unroll is left out whole
 *    (`unrollReady()` false, said once): shadows then end at the ring's Meridian.
 * A hand-written shader is rolled by `zemanisterBent` like everything else (a vertex of the
 * other sheet is brought over there); what it reckons from the place as it stands is its own.
 *
 * `installBend` puts it into three's shader library before anything is compiled:
 *  - `common` gains the uniform and the functions (every built-in shader includes it);
 *  - `project_vertex` bends the projected position, and only that: but for the unroll of a
 *    ring, `mvPosition` itself stays as it was, so fog, the view position and the shadow
 *    coordinates are those of the world as it stands, and so is what the flat shading reads
 *    (the view position; with the unroll in, `zemanisterStood`, on a ring too);
 *  - sprites, which have no `project_vertex`, are moved whole by the drop, the lean and the
 *    roll at their centre;
 *  - every material type's uniform table gets the array, EXCEPT the depth and distance
 *    materials: the shadow pass draws the world unbent and, on a ring, unrolled, as the shadow
 *    lookups expect (the depth type gets `BEND_SHADOW`, the distance type nothing), and the
 *    screen-filling ones, which are no part of the world.
 * three clones a type's uniform table per material but hands a typed array on by reference, so
 * every material of every built-in type reads this one array and no material needs a hook.
 * That leans on three's internals: `installBend` checks it and says so if it ever stops being true.
 *
 * A HAND-WRITTEN SHADER that draws something of the world (dust, tracks, water, sparks) joins
 * in with two lines and one uniform:
 *
 *   uniforms: { zemanisterBend: BEND_UNIFORM, … }
 *   vertexShader:  `… ${BEND_PARS} … void main() { … gl_Position = projectionMatrix * zemanisterBent( mvPosition ); }`
 *
 * where `mvPosition` is its view-space position. It needs three's `cameraPosition` and
 * `viewMatrix`, which every ShaderMaterial has (a RawShaderMaterial must declare them). The
 * sky is drawn by shaders of its own that include none of this: it is never bent.
 *
 * With the weight and the fall both 0 the functions return what they were given, bit for bit,
 * as long as the gain and the ring's radius are 0 too; and with those two 0 a bent picture is
 * worked out as it was before there was a lean or a roll, statement for statement.
 *
 * NAMES IN THE SHADER. three compiles every program as GLSL ES 3.00, which keeps `flat`,
 * `smooth`, `sample`, `common` and more for itself, and these functions are in every program:
 * the level column's half-width is `level` here (`flat` in src/contract/ring.ts).
 *
 * DEBUG: none of its own. The arrays are shown by the systems that write them
 * (`window.__zemanister.systems.lean.debug.uniform`, `systems.ring.debug.uniform` and
 * `.shadow`), and `systems.ring.debug.unrolled` is `unrollReady()`.
 */
import * as THREE from 'three';
import { EDGE } from '../contract/edge';
import { LEAN } from '../contract/lean';

/** The one array: six vec4. [0..7] is the edge system's (core/edge.ts), [8..19] the lean system's (core/lean.ts), [20..23] the ring system's (core/ring.ts). Zero until then. */
export const BEND = new Float32Array(24);
/** How many vec4 the uniform holds: for a shader that must declare it itself. */
export const BEND_SLOTS = 6;
/** The uniform as a ShaderMaterial takes it: `uniforms: { zemanisterBend: BEND_UNIFORM }`. One object, shared. */
export const BEND_UNIFORM: { value: Float32Array } = { value: BEND };
/** What the shadow pass reads in place of BEND: zero but for slot 5's centre z and MINUS the radius (unroll, do not roll). Written by core/ring.ts. */
export const BEND_SHADOW = new Float32Array(24);
/** The same as the depth programs take it. One object, shared. */
export const BEND_SHADOW_UNIFORM: { value: Float32Array } = { value: BEND_SHADOW };

const MARK = 'zemanisterBend';
const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

/**
 * The uniform and the functions, for the top of a vertex shader (before `main`). The same
 * arithmetic as `worldDrop`, `roverDrop` and `dropAt` in src/contract/edge.ts and as `leanAt`
 * in src/contract/lean.ts, from the same numbers.
 */
export const BEND_PARS = /* glsl */ `
uniform vec4 ${MARK}[ ${BEND_SLOTS} ];
// Metres the point of the world at (x, z) is drawn below where it stands (see src/contract/edge.ts).
float zemanisterDrop( vec2 at ) {
	float weight = ${MARK}[ 0 ].z;
	float fall = ${MARK}[ 1 ].w;
	float drop = 0.0;
	if ( fall > 0.0 && weight < 1.0 ) {
		float past = distance( at, ${MARK}[ 1 ].xy ) - ${MARK}[ 1 ].z;
		if ( past > 0.0 ) {
			float t = past / ${f(EDGE.fallRun)};
			float over = max( 0.0, past - ${f(EDGE.fallRun)} );
			drop = ( 1.0 - weight ) * ( fall * t * t + ${f(EDGE.plunge)} * over * over * over );
		}
	}
	if ( weight > 0.0 ) {
		// The dome's curve to its brow, by the weight; beyond the brow, straight down the far slope.
		float far = distance( at, ${MARK}[ 0 ].xy );
		float d = max( 0.0, min( far, ${f(EDGE.hinge)} ) - ${f(EDGE.flat)} );
		float e = max( 0.0, d - ${f(EDGE.steepFrom)} );
		drop += weight * ( ${f(EDGE.gentle)} * d * d + ${f(EDGE.steep)} * e * e * e );
		drop += ${MARK}[ 0 ].w * max( 0.0, far - ${f(EDGE.hinge)} );
	}
	return drop;
}
// Metres the point \`world\` is drawn towards the lean's axis, along x and z (see src/contract/lean.ts).
vec2 zemanisterLean( vec3 world ) {
	float h = min( world.y - ${MARK}[ 3 ].w, ${f(LEAN.top)} );
	vec2 to = ${MARK}[ 2 ].xy - world.xz;
	float r = length( to );
	float reach = r - ${MARK}[ 2 ].z;
	if ( h <= 0.0 || reach <= 0.0 ) return vec2( 0.0 );
	float slope = min( ${f(LEAN.max)}, ${MARK}[ 2 ].w / ( r * sqrt( r ) ) * ( 1.0 + ${MARK}[ 4 ].y * sin( ${MARK}[ 4 ].x + r * ${f(LEAN.wave)} ) ) );
	float d = min( slope * h * h / ( h + ${f(LEAN.foot)} ), ${f(LEAN.share)} * reach );
	d *= smoothstep( ${f(LEAN.near)}, ${f(LEAN.far)}, distance( world, ${MARK}[ 3 ].xyz ) );
	return to * ( d / r );
}
// A ring (src/contract/ring.ts). Metres to add to a world z to stand at its image nearest the roll's centre: whole lengths. 0 where slot 5's radius is 0.
float zemanisterUnroll( float z ) {
	float R = abs( ${MARK}[ 5 ].y );
	if ( R == 0.0 ) return 0.0;
	float L = 6.283185307179586 * R;
	return - L * floor( ( z - ${MARK}[ 5 ].x ) / L + 0.5 );
}
// A view-space position at that image: light, shadow, fog and the eye's direction are then those of the strip unrolled round the centre.
vec4 zemanisterUnrolled( vec4 mv ) {
	if ( ${MARK}[ 5 ].y == 0.0 ) return mv;
	vec3 world = cameraPosition + mv.xyz * mat3( viewMatrix );
	mv.xyz += viewMatrix[ 2 ].xyz * zemanisterUnroll( world.z );
	return mv;
}
// Metres the point \`world\` is moved up (x) and along z (y) by the roll of a ring. Only where slot 5's radius is over 0. (The half-width is \`level\`: GLSL keeps the word flat.)
vec2 zemanisterRing( vec3 world ) {
	float R = ${MARK}[ 5 ].y;
	float L = 6.283185307179586 * R;
	float level = ${MARK}[ 5 ].w;
	float h = world.y - ${MARK}[ 5 ].z;
	float s = world.z - ${MARK}[ 5 ].x;
	float near = s - L * floor( s / L + 0.5 );
	float w = smoothstep( level, 4.0 * level, abs( near ) );
	float a = s / R;
	// (near - s is 0 or whole lengths: a vertex of the other sheet is brought beside the centre, which is where it is.)
	return vec2( w * ( ( R - h ) * ( 1.0 - cos( a ) ) ), near - s + w * ( ( R - h ) * sin( a ) - near ) );
}
// The angle the roll has turned the ground by at \`world\`, radians about the east-west axis: 0 in the level column. Only where slot 5's radius is over 0.
float zemanisterRingTurn( vec3 world ) {
	float R = ${MARK}[ 5 ].y;
	float L = 6.283185307179586 * R;
	float s = world.z - ${MARK}[ 5 ].x;
	float near = s - L * floor( s / L + 0.5 );
	return smoothstep( ${MARK}[ 5 ].w, 4.0 * ${MARK}[ 5 ].w, abs( near ) ) * near / R;
}
// A view-space position, lowered along the world's up by the drop, moved along the ground by the lean and rolled round a ring's axis where \`at\` (view space too) stands.
vec4 zemanisterBentAt( vec4 mv, vec4 at ) {
	bool bent = ${MARK}[ 0 ].z > 0.0 || ${MARK}[ 1 ].w > 0.0;
	bool leant = ${MARK}[ 2 ].w > 0.0;
	bool rolled = ${MARK}[ 5 ].y > 0.0;
	if ( ! bent && ! leant && ! rolled ) return mv;
	// Back to the world: the view matrix is a rotation and a move, so its transpose turns it back.
	vec3 world = cameraPosition + at.xyz * mat3( viewMatrix );
	if ( bent ) mv.xyz -= viewMatrix[ 1 ].xyz * zemanisterDrop( world.xz );
	if ( leant ) {
		vec2 lean = zemanisterLean( world );
		mv.xyz += viewMatrix[ 0 ].xyz * lean.x + viewMatrix[ 2 ].xyz * lean.y;
	}
	if ( rolled ) {
		vec2 roll = zemanisterRing( world );
		mv.xyz += viewMatrix[ 1 ].xyz * roll.x + viewMatrix[ 2 ].xyz * roll.y;
	}
	return mv;
}
vec4 zemanisterBent( vec4 mv ) {
	return zemanisterBentAt( mv, mv );
}
`;

const PROJECT = 'gl_Position = projectionMatrix * mvPosition;';
const PROJECT_BENT = 'gl_Position = projectionMatrix * zemanisterBent( mvPosition );';
/**
 * With the unroll: `mvPosition` itself goes to its image nearest a ring's centre first (see THE
 * UNROLL). Before it does, a flat-shaded face keeps the position as it STANDS for its facet
 * normal: unrolled, a face across the cut at the antipode has vertices one length apart and
 * its facet turns over.
 */
const PROJECT_UNROLLED = `#ifdef FLAT_SHADED\n\tzemanisterStood = - mvPosition.xyz;\n#endif\n\tmvPosition = zemanisterUnrolled( mvPosition );\n\t${PROJECT_BENT}`;
/** That position's varying, for both stages: it goes into three's two `normal_pars` chunks, which every shader that can be flat-shaded includes. */
const STOOD_PARS = '\n#ifdef FLAT_SHADED\n\tvarying vec3 zemanisterStood;\n#endif\n';
/** What three's flat shading takes its facet normal from, in `normal_fragment_begin`: with the unroll it reads `zemanisterStood` there. */
const FACET_X = 'dFdx( vViewPosition )';
const FACET_Y = 'dFdy( vViewPosition )';
/** Sprites: the quad is moved whole, by the drop, the lean and the roll at its centre. */
const SPRITE_BENT = 'gl_Position = projectionMatrix * zemanisterBentAt( mvPosition, modelViewMatrix[ 3 ] );';
/** Where three works out the world position its shadow lookups read, and the same with that position at the same image. */
const WORLDPOS = 'worldPosition = modelMatrix * worldPosition;';
const WORLDPOS_UNROLLED = `${WORLDPOS}\n\tworldPosition.z += zemanisterUnroll( worldPosition.z );`;
/** Material types that are no part of the world, or that draw it for the shadow map. (The depth type is given BEND_SHADOW, not BEND.) */
const UNBENT = new Set(['depth', 'distance', 'background', 'backgroundCube', 'cube', 'equirect']);

let installed: boolean | null = null;
let unrolled = false;

/** The bend is in three's shaders. False before `installBend` and if it could not be put in: nothing may then be bent. */
export function bendReady(): boolean {
  return installed === true;
}

/**
 * The unroll of a ring is in three's shaders too (see THE UNROLL): light, shadow and fog on a
 * ring have no seam at its Meridian. False before `installBend`, where the bend is not in, and
 * where `worldpos_vertex`, `normal_fragment_begin` (with the two `normal_pars` chunks) or the
 * depth type is not shaped as expected: BEND_SHADOW is then read by nobody.
 */
export function unrollReady(): boolean {
  return unrolled;
}

/**
 * Put the bend into three's shader library. Call once, before the first material is compiled
 * (a program compiled earlier would be compiled again). Returns false, having changed
 * nothing, if three's shaders are not shaped as expected: the world is then simply not bent.
 */
export function installBend(): boolean {
  if (installed !== null) return installed;
  const chunks = THREE.ShaderChunk as Record<string, string>;
  const lib = THREE.ShaderLib as Record<string, { uniforms: Record<string, { value: unknown }>; vertexShader: string } | undefined>;
  const sprite = lib.sprite;
  if (chunks.common.includes(MARK)) {
    unrolled = typeof chunks.worldpos_vertex === 'string' && chunks.worldpos_vertex.includes(WORLDPOS_UNROLLED);
    return (installed = true);
  }
  if (!chunks.project_vertex.includes(PROJECT) || !sprite || !sprite.vertexShader.includes(PROJECT)) {
    console.error('[zemanister] the bend was not installed: three\'s shaders are not shaped as expected');
    return (installed = false);
  }
  // Three hands a typed array on to every material's own copy of the table. If it ever copies it, no bend at all beats a bend that is never updated.
  const probe = THREE.UniformsUtils.clone({ [MARK]: BEND_UNIFORM }) as Record<string, { value: unknown }>;
  if (probe[MARK]?.value !== BEND) {
    console.error('[zemanister] the bend was not installed: three no longer shares a typed array between materials');
    return (installed = false);
  }
  // The unroll goes in whole or not at all: a picture unrolled over a shadow map that is not would be worse than neither, and so would flat faces that turn over at the cut.
  const depth = lib.depth;
  const unroll =
    typeof chunks.worldpos_vertex === 'string' &&
    chunks.worldpos_vertex.includes(WORLDPOS) &&
    depth !== undefined &&
    typeof chunks.normal_pars_vertex === 'string' &&
    typeof chunks.normal_pars_fragment === 'string' &&
    typeof chunks.normal_fragment_begin === 'string' &&
    chunks.normal_fragment_begin.includes(FACET_X) &&
    chunks.normal_fragment_begin.includes(FACET_Y);
  chunks.common += BEND_PARS;
  chunks.project_vertex = chunks.project_vertex.replace(PROJECT, unroll ? PROJECT_UNROLLED : PROJECT_BENT);
  sprite.vertexShader = sprite.vertexShader.replace(PROJECT, SPRITE_BENT);
  for (const id of Object.keys(lib)) {
    const entry = lib[id];
    if (entry && !UNBENT.has(id)) entry.uniforms[MARK] = BEND_UNIFORM;
  }
  if (unroll && depth) {
    chunks.worldpos_vertex = chunks.worldpos_vertex.replace(WORLDPOS, WORLDPOS_UNROLLED);
    chunks.normal_pars_vertex += STOOD_PARS;
    chunks.normal_pars_fragment += STOOD_PARS;
    chunks.normal_fragment_begin = chunks.normal_fragment_begin.replace(FACET_X, 'dFdx( zemanisterStood )').replace(FACET_Y, 'dFdy( zemanisterStood )');
    depth.uniforms[MARK] = BEND_SHADOW_UNIFORM;
  } else {
    console.error("[zemanister] the unroll of a ring was not installed: three's shaders are not shaped as expected, and the Wheel's shadows will end at its Meridian");
  }
  unrolled = unroll;
  return (installed = true);
}

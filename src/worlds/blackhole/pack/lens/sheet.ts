/**
 * The sheet the lens is drawn on: one mesh, `hole-lens`, that redraws what lies beyond the
 * black hole as its gravity shows it. For every pixel it turns the eye's ray where that ray
 * comes closest to the hole (the law: law.ts) and looks where the turned ray meets the plane of
 * the disc. What it finds there is the REAL disc: the disc's own pattern function with the
 * disc's own uniforms (`DISC_LIGHT` in disc.ts), so the far side is seen arched over the
 * shadow band for band, turning and flowing as the floor under the wheels does. Over that it
 * draws the thin ring of light that has been all the way round the hole, and the shadow itself,
 * round to the pixel where the hole's sphere is a polygon.
 *
 * WHY A MESH AND NOT A PASS OVER THE PICTURE. The post chain has no depth to tell the far side
 * from a lamp in front of it, the holograms write none, and the low tier and `?nofx` have no
 * chain at all. So the sheet is a thing of the scene, as the bodies of the sky are (the hole
 * seen from space is drawn the same way: src/world/sky/bodies/hole.ts): a cube round the
 * camera, at the far plane, after the whole world and after the stars. The depth test then
 * does what no pass could: whatever stands nearer is never touched. Far from the hole the
 * vertex stage squashes the cube to one square that just holds the circle the lens reaches
 * (3.7 shadow radii), so only that patch of sky is shaded; from within 115 m of the hole's
 * middle, where the circle is too wide for a square, the whole cube is kept.
 *
 * WHAT A PIXEL DOES, in scene metres (`FRAGMENT`; `imageOf` below is the same arithmetic in
 * TypeScript, step for step, for the checks):
 *   0  not armed: nothing. (The program's first draw links it and draws nothing: lens.ts.)
 *   1  how far along the ray the hole is passed; behind the eye: nothing.
 *   2  how close the ray comes, in shadow radii (`pass`); outside the lens's circle: nothing.
 *   3  what one pixel spans there. Every width is worked out from the pixel's angle, never
 *      measured between neighbours: two pixels on either side of a fold disagree wildly.
 *   4  the ground the unbent ray would meet: the rover's own is not bent (`lensKeep`), and
 *      ground that lies just past where the ray comes closest to the hole is hardly bent
 *      (`lensPast`: there the far side, which is the sheet's, joins the near side, which is
 *      the mesh's, and a ring of the disc must not turn a corner between them). The disc's
 *      mesh asks the same of the same point (`lensTakes`), so where the mesh steps aside the
 *      sheet has the same bend, and where the bend is nothing the mesh is in front.
 *   5  the ray turned towards the hole, and how far on it meets the disc's plane (`reach`).
 *   6  the disc's light there. A pixel of the arch spans far more of the disc than a pixel of
 *      the floor: the ray comes down slanting, and a pixel further out is also turned less, so
 *      the whole far side, 156 m of it, is squeezed into an arch 12 m thick (as it stands over
 *      the hole from the pier: from 1.25 to 1.65 shadow radii). Reckoned from there, at 720
 *      lines: one pixel is 1.0 m of the disc at the arch's inner edge and 3.0 m at its outer,
 *      where the slant alone would say 0.3 and 1.3. Both are counted, so the disc's fine
 *      detail melts instead of sparkling. Seen from below (the ray went under the plane
 *      before it came closest) the light is the underside's, dimmer; otherwise it is lifted
 *      over the disc's own level, the more the further the turned ray ran, so that the arch
 *      glows where the floor only shines.
 *   7  the thin ring, 1.04 radii out, as the hole seen from space has it: kept as bright
 *      where it is narrower than a pixel by drawing it wider and fainter, and brighter on the
 *      side that turns towards the eye (the disc turns about +Y, as its bands do).
 *   8  the shadow: black inside one radius, with a soft edge one pixel wide.
 *   9  out through the colour space of whatever is drawn into, times how much is there.
 *
 * RULES IT KEEPS. Nothing here runs per frame: the sheet has no JavaScript after it is built,
 * and its uniforms are the disc's own objects, which the disc already keeps. One program
 * (`blackhole-lens`), linked with its world. The sky is not bent by the edge of a world or by
 * the lean, and neither is this. What STANDS beyond the hole (two of the Watchers' posts, the
 * rocks of the outer disc, the pastimes adrift) is the kit's and cannot step aside: it stays
 * small and straight in front of the bent light.
 *
 * UNDER A SHIP the world is drawn `zemanisterSunk` off its own place (contract/space.ts; zero
 * at every other time), the hole and its disc with it. The sheet is a thing of the sky and is
 * not moved, so it takes the eye as it stands to the world's own place (the camera less that
 * vector: `zemanisterEye`, which the law's text brings: `LENS_LAW` in disc.ts) wherever it
 * measures to the hole or to the disc's plane; the eye's ray itself needs nothing. With the
 * vector zero both stages are what they were, bit for bit. `rayAt` and `imageOf` take such an
 * eye too: the camera's, less the vector.
 *
 * DEBUG: `__zemanister.systems['blackhole:lens'].debug`: `probe` and `trace` are `rayAt` and
 * `imageOf` with the camera's eye.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../../config';
import { SUNK_UNIFORM } from '../../../../contract/space';
import { GLSL_SKY_PROJECT, SKY_FADE_BLENDING, SKY_ORDER, SKY_SINK, skyColor } from '../../../../world/sky/shared';
import { DISC_LIGHT, GLOW_BAND, LENS_LAW } from '../disc';
import { CX, CZ, DISC, HOLE_RADIUS, WORLD } from '../layout';
import { LENS, LENS_PLACE, glsl, lensBend, lensKeep, lensPast } from './law';

/** The material's name, which three gives its program: the system finds the program by it (lens.ts). */
export const SHEET_PROGRAM = 'blackhole-lens';

/** How far out the sheet draws, in shadow radii: a little past where the bend ends, so that its edge lies where it draws what is there anyway. */
const REACH = LENS.fadeTo * LENS.cover;
/** The sine of the half-angle of the lens's circle past which the cube is kept whole (a square that held it would be wider than any view). */
const WHOLE = 0.97;

/** The thin ring's light, and how much brighter the side that turns towards the eye is: the hole's own, as it is seen from space (sky.ts, `space`). */
const SPACE = WORLDS[WORLD].sky.space;
const RING = SPACE.family === 'hole' ? { light: SPACE.ring, beaming: SPACE.beaming } : { light: '#ffffff', beaming: 0 };

const VERTEX = /* glsl */ `
uniform vec3 zemanisterSunk;
varying vec3 vDirection;
${GLSL_SKY_PROJECT}
${LENS_PLACE}
void main() {
	// From the hole back to the eye, and the square's two axes across that: level, and up (north, seen from above).
	// (The hole as it is drawn: under a ship its world stands zemanisterSunk off its own place.)
	vec3 back = cameraPosition - zemanisterSunk - LENS_HOLE;
	float range = max( length( back ), 1e-3 );
	back /= range;
	vec3 right = normalize( cross( abs( back.y ) > 0.9 ? vec3( 0.0, 0.0, - 1.0 ) : vec3( 0.0, 1.0, 0.0 ), back ) );
	vec3 up = cross( back, right );
	// The sine of the half-angle of the circle of sky the lens reaches.
	float sine = ${glsl(REACH)} * LENS_RADIUS / range;
	vec3 direction = position;
	// One square, one unit towards the hole, that just holds that circle (and a little to spare).
	if ( sine < ${glsl(WHOLE)} ) direction = - back + ( right * position.x + up * position.y ) * ( tan( asin( sine ) ) * 1.02 + 0.01 );
	vDirection = direction;
	gl_Position = skyProjectSeen( direction );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uRingLight;
uniform float uBeaming;
uniform float uArmed;
varying vec3 vDirection;
${DISC_LIGHT}
${LENS_LAW}
void main() {
	vec3 ray = normalize( vDirection );
	// What one pixel spans, as an angle.
	float pixel = length( fwidth( ray ) );
	// (0)
	if ( uArmed < 0.5 ) discard;

	// (1) From the eye as it stands to the world's own place (see UNDER A SHIP in the header).
	vec3 hole = LENS_HOLE - zemanisterEye;
	float along = dot( hole, ray );
	if ( along <= 0.0 ) discard;
	// (2) From where the ray comes closest, to the hole's middle.
	vec3 inward = hole - ray * along;
	float off = length( inward );
	float pass = off / LENS_RADIUS;
	if ( pass > ${glsl(REACH)} ) discard;
	// (3) One pixel where the ray passes, in shadow radii.
	float passBlur = max( pixel * along / LENS_RADIUS, 1e-5 );
	// (4) How much of the bend the ground the unbent ray meets leaves: the rover's own none, and what lies just past the ray's closest approach next to none.
	float keep = 1.0;
	float straight = abs( ray.y ) > 1e-5 ? hole.y / ray.y : - 1.0;
	if ( straight > 0.0 ) keep = lensKeep( zemanisterEye.xz + ray.xz * straight, uRover.xy );
	if ( straight > along ) keep *= lensPast( straight - along, off );
	// (5)
	float facing = along / max( length( hole ), 1e-4 );
	float bend = lensBend( pass, facing ) * keep;
	vec3 toward = inward / max( off, 1e-4 );
	vec3 bent = ray * cos( bend ) + toward * sin( bend );
	float reach = abs( bent.y ) > 1e-5 ? inward.y / bent.y : - 1.0;

	vec4 sum = vec4( 0.0 );
	// (6)
	if ( pass >= 1.0 && reach >= 0.0 ) {
		vec2 at = LENS_HOLE.xz - inward.xz + bent.xz * reach;
		// What the pixel spans of the disc: its own width carried down the slant of the turned ray, and what the next pixel out is turned less by.
		float spread = abs( lensBend( pass + passBlur, facing ) * keep - bend );
		float w = max( ( pixel * ( along + reach ) + reach * spread ) / max( abs( bent.y ), 0.02 ), 1e-3 );
		vec4 light = discLight( at, w );
		float gain = inward.y > 0.0
			? ${glsl(LENS.under)}
			: 1.0 + ( ${glsl(LENS.lift)} - 1.0 ) * smoothstep( 0.0, ${glsl(LENS.liftOver)}, reach ) * ( 1.0 - smoothstep( 0.8 * ${glsl(LENS.fadeFrom)}, ${glsl(LENS.fadeFrom)}, pass ) );
		sum = vec4( light.rgb * gain, light.a );
	}
	// (7)
	float thin = min( ${glsl(LENS.ring.thin)}, ${glsl(LENS.ring.perRadius)} * max( along, 1.0 ) / LENS_RADIUS );
	float width = max( thin, passBlur * 1.3 );
	float away = ( pass - 1.0 - ${glsl(LENS.ring.off)} * thin ) / width;
	// Where this pixel's part of the ring is going: round +Y, as the disc's bands turn.
	float doppler = 1.0 + uBeaming * 0.8 * dot( cross( vec3( 0.0, 1.0, 0.0 ), - toward ), - ray );
	float ring = exp( - away * away ) * ( thin / width ) * doppler;
	sum += vec4( uRingLight * ring, min( ring, 1.0 ) * ( 1.0 - sum.a ) );
	// (8)
	float shadow = clamp( ( 1.0 - pass ) / passBlur + 0.5, 0.0, 1.0 );
	sum = sum * ( 1.0 - shadow ) + vec4( 0.0, 0.0, 0.0, shadow );
	if ( sum.a <= 1e-4 ) discard;
	// (9) The disc and the ring are meant to glow: their colours go out as bright as they are.
	gl_FragColor = vec4( sum.rgb / sum.a, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor *= sum.a;
}
`;

export interface LensSheet {
  /** Holds the mesh; `userData.selfCulled`: seen from everywhere on this world. */
  readonly group: THREE.Group;
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /** The uniform `uArmed`. 0: the sheet is drawn and draws nothing. 1: it draws the bent light. */
  readonly armed: { value: number };
  dispose(): void;
}

/** The sheet, not armed. `disc` is the disc's own material: its uniforms are handed on by reference, so the sheet's disc is the disc. */
export function makeSheet(disc: THREE.ShaderMaterial): LensSheet {
  const armed = { value: 0 };
  const material = new THREE.ShaderMaterial({
    name: SHEET_PROGRAM,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...disc.uniforms,
      uRingLight: { value: skyColor(RING.light) },
      uBeaming: { value: RING.beaming },
      uArmed: armed,
      // (The sky's own vertex helper declares it. The sheet is never lowered with the sky: it paints what it sees.)
      uSkySink: SKY_SINK,
      // Where a ship's climb or landing has the world drawn off its own place: the one vector, shared (the disc's set holds it too).
      zemanisterSunk: SUNK_UNIFORM,
    },
    side: THREE.BackSide,
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const geometry = new THREE.BoxGeometry(2, 2, 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'hole-lens';
  mesh.frustumCulled = false;
  // After the world, the stars and the bodies of the sky; before a cloud layer, if this sky ever has one.
  mesh.renderOrder = SKY_ORDER.clouds - 1;
  const group = new THREE.Group();
  group.name = 'blackhole-lens';
  group.userData.selfCulled = true;
  group.add(mesh);
  return {
    group,
    mesh,
    material,
    armed,
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/* ------------------------------------------------------- the same, in TypeScript */

export interface LensPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * What the sheet makes of one ray:
 *   shadow   it passes inside one radius: black
 *   ring     it passes through the middle of the thin ring (within half the ring's width)
 *   gap      turned, it comes down inside the disc's inner edge, where nothing is lit
 *   disc     it comes down on the disc (or on the ring of light in the gap), seen from above
 *   under    the same, seen from below: the ray went under the plane before it came closest
 *   beyond   it comes down past the disc's rim
 *   sky      the sheet draws nothing of the disc: the hole is behind the eye, the ray passes
 *            outside the lens's circle, or turned as it is it never meets the plane
 */
export type LensKind = 'shadow' | 'ring' | 'gap' | 'disc' | 'under' | 'beyond' | 'sky';

export interface LensImage {
  kind: LensKind;
  /** Radians the ray is turned. */
  bend: number;
  /** Where the turned ray meets the disc's plane, scene x and z, and how far that is from the hole's axis; NaN where it meets none. */
  x: number;
  z: number;
  radius: number;
  /** The unbent ray meets lit ground before it comes closest to the hole: the disc's own mesh stands in front of the sheet there. */
  covered: boolean;
}

/** Something is lit `radius` metres from the axis: the disc, or the ring of light in the gap. */
function lit(radius: number): boolean {
  return (radius >= DISC.inner && radius <= DISC.outer) || (radius >= GLOW_BAND.from && radius <= GLOW_BAND.to);
}

/**
 * The unit ray from `eye` that passes the hole's middle at `pass` shadow radii, `clock` degrees
 * round it, written to `out`. The clock is the vertex stage's square: 0 is up (north, for an
 * eye more than 64 degrees over the hole), 90 to the right. False, with `out` as it was: no ray
 * from there passes that far out (the eye is nearer the hole than that).
 */
export function rayAt(eye: Readonly<LensPoint>, pass: number, clock: number, out: LensPoint): boolean {
  let bx = eye.x - CX;
  let by = eye.y;
  let bz = eye.z - CZ;
  const range = Math.max(Math.hypot(bx, by, bz), 1e-3);
  const sine = (pass * HOLE_RADIUS) / range;
  if (!(sine <= 1)) return false;
  bx /= range;
  by /= range;
  bz /= range;
  // cross(reference, back): the reference is up, or south-to-north for an eye that looks down the axis.
  let rx = Math.abs(by) > 0.9 ? by : bz;
  let ry = Math.abs(by) > 0.9 ? -bx : 0;
  let rz = Math.abs(by) > 0.9 ? 0 : -bx;
  const norm = Math.hypot(rx, ry, rz);
  rx /= norm;
  ry /= norm;
  rz /= norm;
  const ux = by * rz - bz * ry;
  const uy = bz * rx - bx * rz;
  const uz = bx * ry - by * rx;
  const cosine = Math.sqrt(1 - sine * sine);
  const a = (clock * Math.PI) / 180;
  const up = Math.cos(a) * sine;
  const across = Math.sin(a) * sine;
  out.x = -bx * cosine + ux * up + rx * across;
  out.y = -by * cosine + uy * up + ry * across;
  out.z = -bz * cosine + uz * up + rz * across;
  return true;
}

/**
 * The fragment stage's arithmetic for the unit `ray` from `eye`, with the rover at (roverX,
 * roverZ): steps 1, 2 and 4 to 8 of the header, without the widths. Allocates: for checks.
 */
export function imageOf(eye: Readonly<LensPoint>, ray: Readonly<LensPoint>, roverX: number, roverZ: number): LensImage {
  const image: LensImage = { kind: 'sky', bend: 0, x: NaN, z: NaN, radius: NaN, covered: false };
  // (1)
  const hx = CX - eye.x;
  const hy = -eye.y;
  const hz = CZ - eye.z;
  const along = hx * ray.x + hy * ray.y + hz * ray.z;
  // (4)
  let keep = 1;
  const straight = Math.abs(ray.y) > 1e-5 ? hy / ray.y : -1;
  if (straight > 0) {
    const gx = eye.x + ray.x * straight;
    const gz = eye.z + ray.z * straight;
    keep = lensKeep(gx, gz, roverX, roverZ);
    image.covered = straight < along && lit(Math.hypot(gx - CX, gz - CZ));
  }
  if (along <= 0) return image;
  // (2)
  const ix = hx - ray.x * along;
  const iy = hy - ray.y * along;
  const iz = hz - ray.z * along;
  const off = Math.hypot(ix, iy, iz);
  const pass = off / HOLE_RADIUS;
  if (pass > REACH) return image;
  // (8)
  if (pass < 1) {
    image.kind = 'shadow';
    return image;
  }
  // (4), its other half: ground just past the ray's closest approach leaves next to nothing of the bend.
  const past = straight > along ? lensPast(straight - along, off) : 1;
  // (5)
  const bend = lensBend(pass, along / Math.max(Math.hypot(hx, hy, hz), 1e-4), keep, past);
  image.bend = bend;
  const n = Math.max(off, 1e-4);
  const cos = Math.cos(bend);
  const sin = Math.sin(bend);
  const bentX = ray.x * cos + (ix / n) * sin;
  const bentY = ray.y * cos + (iy / n) * sin;
  const bentZ = ray.z * cos + (iz / n) * sin;
  const reach = Math.abs(bentY) > 1e-5 ? iy / bentY : -1;
  // (6)
  if (reach >= 0) {
    image.x = CX - ix + bentX * reach;
    image.z = CZ - iz + bentZ * reach;
    image.radius = Math.hypot(image.x - CX, image.z - CZ);
    image.kind = image.radius > DISC.outer ? 'beyond' : !lit(image.radius) ? 'gap' : iy > 0 ? 'under' : 'disc';
  }
  // (7)
  const thin = Math.min(LENS.ring.thin, (LENS.ring.perRadius * Math.max(along, 1)) / HOLE_RADIUS);
  if (Math.abs(pass - 1 - LENS.ring.off * thin) <= 0.5 * thin) image.kind = 'ring';
  return image;
}

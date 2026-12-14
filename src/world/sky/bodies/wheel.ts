/**
 * A ring habitat seen from outside: a short open band, land on its inner face, hull on its
 * outer, along each rim a parapet and, over an open arcade, a line of light, and nothing in
 * the middle. The fifth family of sky body (`WheelBodyDef`), for the one world that is such a
 * ring (src/contract/ring.ts): hung small in a neighbour's sky, staged in open space, and what
 * the ring itself is handed over to when a craft has left it (world/space).
 *
 * WHY A MESH. The round families are spheres worked out per pixel on a square; a ring is not
 * round, it is open, and its far inner face shows through its middle. So, like the lump, it
 * is a real mesh hung a fixed way off: 48 flat panels round, each lit as one facet. It has
 * no depth of its own (everything in the sky is parked on the far plane and writes none), so
 * its faces are drawn in an order that is right from every side with the back faces culled:
 * the land, the walls' inner faces, the hull, the walls' outer faces. Whatever of the first
 * two shows is on the far side of the ring from the eye, and whatever of the last two shows
 * is on the near side and lies over it.
 *
 * ITS SIZE is the angular radius of the sphere that just holds its floor circle:
 * asin( floor radius / distance to its middle ). That, not the tangent, is what makes the mesh
 * geometrically similar to the ring it stands for at any size: hung where the real ring is
 * drawn, with the real ring's width, it IS that ring's picture, perspective included.
 * But for the widest size a body can be given (bodies.ts, MAX_RADIUS): that is what an eye
 * INSIDE that sphere is answered, where no size is the ring's picture, and there it is not
 * drawn at all (bodies.ts, `refresh`): the ring's own land is all round the eye.
 *
 * HOW IT STANDS (`orientWheel`). Its axis lies in the vertical plane through the line of sight,
 * tipped from the line back to the eye by 90 - `open` degrees, TOWARDS THE LEVEL: up where the
 * body hangs above the eye, down where it hangs below. So a ring whose axis really is level,
 * seen from the east or the west and told how far it is opened ( 90 less the elevation it is
 * seen at ), stands exactly as it does in the scene, wherever it was hung before: nothing is
 * kept from call to call. `roll` turns that plane about the line of sight; `turned` is its
 * spin, about its own axis, the right-handed way about the end that points to the eye's side.
 * That is the ring's picture from the line its axis runs along and from nowhere else: off
 * that line a real ring's axis does not follow the eye. So whoever knows which way the axis
 * really runs says so (`bearing`, a compass bearing in degrees: `SkyBody.axis`), and the ring
 * then stands with its axis level along it, the end nearer the eye towards it, whatever
 * `open` and `roll` are: on that line the two ways of standing it are the same.
 *
 * LIGHT. The hull and the walls are lit by the one sun of the sky, facet by facet, with the
 * unlit side in `night`. The land is not: it is lit by the ring's own line of sun all the way
 * round, as it is for whoever drives on it, so it shows evenly. The line of light is itself.
 * In a day sky (`uDaylight`) it pales into the sky as the lump does.
 *
 * RULES KEPT. One program, compiled on first need (`ctx.sky.prepare`); one draw call; about
 * 1,150 triangles; colours are uniforms, so one geometry serves every ring of one width and
 * the pool can hand a waiting one out again. Lowered with a sky that comes down to meet a bent
 * ground, as everything up here. NOT TURNED with a sky that turns (shared.ts, SKY_TURN): its
 * material carries no `uSkyTurn`, which three then leaves at zero, and the helper asks the
 * sine alone. The sky turns because the ring does; seen from outside the ring stands where it
 * is hung and turns by its own `spin`, and a ring handed over while the sky is still running
 * down must be exactly where the land was. (No sky that turns hangs a ring up as its own.)
 * Still with reduced motion, by the clock the sky gives its bodies. Nothing is allocated after
 * the geometry is made. Reckoned, not seen: nobody has yet looked at it.
 *
 * DEBUG: none of its own. What hangs in the sky on show is `systems.sky.debug.fixtures()`; a
 * ring the flight has hung is in `systems.flight.debug.space.globes`.
 */
import * as THREE from 'three';
import type { WheelBodyDef } from '../../../contract/sky';
import { GLSL_SKY_PROJECT, SKY_SINK, SUN_DIRECTION, createRandom, skyColor } from '../shared';

/** Panels round the ring. */
const SEGMENTS = 48;
/** Strips of land across the band: enough for the patches to read as country. */
const STRIPS = 3;
/**
 * In radii of the floor (the ring's own are 120.36 m): the hull's skin lies this far under the
 * floor (1.5 m); a wall's parapet stands this far towards the axis (3 m) and its top this far
 * (14 m), open between the two as the real arcade is; the line of light along that top is
 * this deep (3.6 m for the lintel's 3: deep enough to be a pixel on a thumbnail).
 */
const SKIN = 0.0125;
const PARAPET = 0.025;
const WALL = 0.116;
const LIGHT = 0.03;
/** What a panel is: the hull and the walls, the land, the line of light (`aPaint.x`). */
const HULL = 0;
const LAND = 1;
const LINE = 2;

/** How far the ring reaches from its middle, in radii of its floor: the corner of its hull. For the view's cull. */
export function wheelReach(width: number): number {
  return Math.hypot(1 + SKIN, width / 2);
}

export const WHEEL_VERTEX = /* glsl */ `
attribute vec2 aPaint;
varying vec3 vRelative;
varying vec2 vPaint;
${GLSL_SKY_PROJECT}
void main() {
	vPaint = aPaint;
	vRelative = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	gl_Position = skyProject( vRelative );
}
`;

export const WHEEL_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uHull;
uniform vec3 uLand;
uniform vec3 uLight;
uniform vec3 uNight;
uniform float uShow;
uniform float uDaylight;
varying vec3 vRelative;
varying vec2 vPaint;

void main() {
	// Face normal from screen-space derivatives, as the lump's: every panel is one flat facet.
	vec3 facet = cross( dFdx( vRelative ), dFdy( vRelative ) );
	float area = length( facet );
	// Degenerate derivatives (a sample on a sliver) would normalise to NaN.
	vec3 normal = area > 0.0 ? facet / area : - normalize( vRelative );
	float sun = clamp( dot( normal, uSunDirection ), 0.0, 1.0 );
	// What the panel is (the same on its four corners): x is 0 for hull, 1 for land, 2 for the line of light; y its tone.
	float land = 1.0 - min( abs( vPaint.x - 1.0 ), 1.0 );
	float glow = clamp( vPaint.x - 1.0, 0.0, 1.0 );
	float own = land + glow;
	// The line of light is as bright as its data says in a dark sky; in a day sky it is no brighter than paint, or it would glow against the blue.
	vec3 lamp = mix( uLight, min( uLight, vec3( 1.0 ) ), uDaylight );
	// As it is with all the light it can have, and as it is lit: the hull by the sun, the land and the line by themselves.
	vec3 plain = ( uHull * ( 1.0 - own ) + uLand * land ) * vPaint.y + lamp * glow;
	float lit = mix( 0.1 + 0.9 * sun, 1.0, own );
	vec3 color = mix( mix( uNight, uHull * vPaint.y, sun ), plain, own );
	// In a daytime sky the lit side pales the sky towards its colour and the dark side is simply
	// sky, as the lump: blended over whatever the sky is there. In a dark sky it is solid.
	gl_FragColor = vec4( mix( color, plain, uDaylight ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor *= mix( 1.0, lit * 0.62, uDaylight ) * uShow;
}
`;

export function wheelUniforms(): Record<string, THREE.IUniform> {
  return {
    uSunDirection: { value: SUN_DIRECTION.clone() },
    uHull: { value: new THREE.Color() },
    uLand: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
    uNight: { value: new THREE.Color() },
    uShow: { value: 0 },
    uDaylight: { value: 0 },
    uSkySink: SKY_SINK,
    // No `uSkyTurn`: see NOT TURNED in the header.
  };
}

export function configureWheel(uniforms: Record<string, THREE.IUniform>, def: WheelBodyDef): void {
  skyColor(def.hull, uniforms.uHull.value as THREE.Color);
  skyColor(def.land, uniforms.uLand.value as THREE.Color);
  skyColor(def.light, uniforms.uLight.value as THREE.Color);
  skyColor(def.night, uniforms.uNight.value as THREE.Color);
}

/**
 * The band, its axis along local +Z and its floor circle of radius 1 in the local XY plane,
 * `width` across (a share of that radius). The same every visit. Panels do not share
 * vertices: what a panel is and its tone are the same on its four corners.
 */
export function wheelGeometry(width: number): THREE.BufferGeometry {
  const half = Math.max(width, 0.02) / 2;
  const random = createRandom(31416);
  const positions: number[] = [];
  const paints: number[] = [];
  const indices: number[] = [];

  /** One flat panel, its corners in order round it, wound so that its front is the side `(nx, ny, nz)` points out of. */
  const panel = (corners: readonly (readonly [number, number, number])[], nx: number, ny: number, nz: number, part: number, tone: number): void => {
    const [a, b, c] = corners;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const facing = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    const base = positions.length / 3;
    for (const corner of corners) {
      positions.push(corner[0], corner[1], corner[2]);
      paints.push(part, tone);
    }
    if (facing >= 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  /** Where panel `i` begins and ends round the ring, and its middle: cosines and sines. */
  const round = (i: number): { c0: number; s0: number; c1: number; s1: number; cm: number; sm: number } => {
    const from = (i / SEGMENTS) * Math.PI * 2;
    const to = ((i + 1) / SEGMENTS) * Math.PI * 2;
    const mid = (from + to) / 2;
    return { c0: Math.cos(from), s0: Math.sin(from), c1: Math.cos(to), s1: Math.sin(to), cm: Math.cos(mid), sm: Math.sin(mid) };
  };
  /** A panel of a cylinder of radius `r` between two heights along the axis. */
  const along = (i: number, r: number, z0: number, z1: number, out: number, part: number, tone: number): void => {
    const { c0, s0, c1, s1, cm, sm } = round(i);
    panel(
      [
        [c0 * r, s0 * r, z0],
        [c1 * r, s1 * r, z0],
        [c1 * r, s1 * r, z1],
        [c0 * r, s0 * r, z1],
      ],
      cm * out,
      sm * out,
      0,
      part,
      tone,
    );
  };
  /** A panel of a flat ring between two radii at the height `z`, facing `out` along the axis. */
  const across = (i: number, r0: number, r1: number, z: number, out: number, part: number, tone: number): void => {
    const { c0, s0, c1, s1 } = round(i);
    panel(
      [
        [c0 * r0, s0 * r0, z],
        [c1 * r0, s1 * r0, z],
        [c1 * r1, s1 * r1, z],
        [c0 * r1, s0 * r1, z],
      ],
      0,
      0,
      out,
      part,
      tone,
    );
  };

  const top = 1 - WALL;
  const lintel = top + LIGHT;
  const parapet = 1 - PARAPET;
  const skin = 1 + SKIN;

  // 1. The land: the inner face, in patches of lighter and darker country.
  for (let i = 0; i < SEGMENTS; i++) {
    for (let k = 0; k < STRIPS; k++) {
      const z0 = -half + (2 * half * k) / STRIPS;
      along(i, 1, z0, z0 + (2 * half) / STRIPS, -1, LAND, 0.8 + 0.2 * random());
    }
  }
  // 2. The walls' inner faces: the parapet, and over the open arcade the line of light along their tops.
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < SEGMENTS; i++) {
      across(i, parapet, 1, side * half, -side, HULL, 0.9);
      across(i, top, lintel, side * half, -side, LINE, 1);
    }
  }
  // 3. The hull: the outer face, a rib on every fourth panel.
  for (let i = 0; i < SEGMENTS; i++) along(i, skin, -half, half, 1, HULL, i % 4 === 0 ? 0.78 : 1);
  // 4. The walls' outer faces: the parapet down to the hull's skin, a bay in two, and the line of light again.
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < SEGMENTS; i++) {
      across(i, parapet, skin, side * half, side, HULL, i % 2 === 0 ? 1 : 0.9);
      across(i, top, lintel, side * half, side, LINE, 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aPaint', new THREE.Float32BufferAttribute(paints, 2));
  geometry.setIndex(indices);
  return geometry;
}

const back = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const axis = new THREE.Vector3();
const beside = new THREE.Vector3();
const basis = new THREE.Matrix4();
const spun = new THREE.Quaternion();
const LEVEL = new THREE.Vector3(0, 1, 0);
const NORTH = new THREE.Vector3(0, 0, -1);
const AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Stand the ring's mesh as the header says (HOW IT STANDS): `towards` is where it hangs (a unit
 * vector from the eye), `open` how far its plane is opened to the eye in degrees (0 edge-on,
 * 90 face-on), `roll` degrees about the line of sight, `turned` radians of spin about its own
 * axis. `bearing`: the compass bearing of its level axis in degrees, where that is known (NaN:
 * it is not); `open` and `roll` are then not used. Writes the mesh's quaternion and nothing
 * else; keeps nothing. Allocates nothing.
 */
export function orientWheel(mesh: THREE.Object3D, towards: Readonly<THREE.Vector3>, open: number, roll: number, turned: number, bearing: number): void {
  if (bearing === bearing) {
    // Its axis level along the bearing given, the end nearer the eye towards it; upright beside it.
    const by = THREE.MathUtils.degToRad(bearing);
    axis.set(Math.sin(by), 0, -Math.cos(by));
    if (axis.dot(towards) > 0) axis.negate();
    beside.copy(LEVEL);
    right.crossVectors(beside, axis);
    mesh.quaternion.setFromRotationMatrix(basis.makeBasis(right, beside, axis));
    if (turned !== 0) mesh.quaternion.multiply(spun.setFromAxisAngle(AXIS, turned));
    return;
  }
  back.copy(towards).negate();
  // The level line across the line of sight; straight above or below, where there is none, east to west.
  right.crossVectors(towards, LEVEL);
  if (right.lengthSq() < 1e-12) right.crossVectors(towards, NORTH);
  right.normalize();
  up.crossVectors(back, right);
  if (roll !== 0) {
    // About the line of sight, as a round body's face is rolled (`rotateZ` of a face that looks back at the eye).
    const by = THREE.MathUtils.degToRad(roll);
    beside.copy(right);
    right.multiplyScalar(Math.cos(by)).addScaledVector(up, Math.sin(by));
    up.multiplyScalar(Math.cos(by)).addScaledVector(beside, -Math.sin(by));
  }
  // Tipped from the line back to the eye, towards the level.
  const tip = THREE.MathUtils.degToRad(90 - THREE.MathUtils.clamp(open, 0, 90)) * (towards.y < 0 ? -1 : 1);
  axis.copy(back).multiplyScalar(Math.cos(tip)).addScaledVector(up, Math.sin(tip));
  beside.copy(up).multiplyScalar(Math.cos(tip)).addScaledVector(back, -Math.sin(tip));
  mesh.quaternion.setFromRotationMatrix(basis.makeBasis(right, beside, axis));
  if (turned !== 0) mesh.quaternion.multiply(spun.setFromAxisAngle(AXIS, turned));
}

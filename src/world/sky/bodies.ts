/**
 * Other worlds in the sky: the two small moons of Mars, and the moon and Mars themselves as
 * the flight sees them from space.
 *
 * A world seen from space is not a mesh. It is a sphere worked out per pixel from the view
 * direction, so its edge is round and its surface has detail at any size, from a dot ahead
 * to a globe that fills the view from low orbit. The low-poly look is painted: the surface
 * is cut into flat facets whose size follows the size on screen, with polygonal pits.
 */
import * as THREE from 'three';
import { PALETTE, WORLDS } from '../../config';
import type { SkyBody, Vec3Like, WorldId } from '../../types';
import { BODY_VERTEX, SKY_FADE_BLENDING } from './planet';
import {
  GLSL_DITHER,
  GLSL_NOISE,
  GLSL_SKY_PROJECT,
  SKY_ORDER,
  SUN_DIRECTION,
  createRandom,
  linear,
  skyDirection,
} from './shared';

/* ------------------------------------------------------------ moons of Mars */

/** Arbitrary: sky objects have no parallax, only their angular size matters. */
const DISTANCE = 100;

/**
 * Where the two hang (bearing, elevation) and their angular radii, degrees: low in the north,
 * so both are in the picture on the drive out of the base without tilting the camera.
 */
const MARS_MOONS = [
  { bearing: -8, elevation: 10.5, radius: 0.95, stretch: [1.28, 0.9, 1.0], spin: 0.021, seed: 7 },
  { bearing: 12, elevation: 7.5, radius: 0.5, stretch: [1.0, 0.8, 1.2], spin: -0.034, seed: 19 },
] as const;

const MARS_MOON_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uColor;
uniform float uBrightness;
varying vec3 vRelative;

void main() {
	// Face normal from screen-space derivatives: flat facets without duplicating vertices.
	vec3 facet = cross( dFdx( vRelative ), dFdy( vRelative ) );
	float area = length( facet );
	vec3 normal = area > 0.0 ? facet / area : - normalize( vRelative );
	float sun = clamp( dot( normal, uSunDirection ), 0.0, 1.0 );
	// A moon in a daytime sky: its lit side pales the sky towards white, its dark side is simply
	// sky. Blended over whatever the sky is there, so it can never end up brighter than its own
	// colour and bloom, however pale the horizon behind it.
	gl_FragColor = vec4( uColor, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor *= ( 0.1 + 0.9 * sun ) * 0.62 * uBrightness;
}
`;

/** A lumpy rock: an icosahedron pulled out of round, the same every visit. */
function lumpGeometry(seed: number, stretch: readonly [number, number, number]): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const random = createRandom(seed);
  const phase = [random() * 6, random() * 6, random() * 6];
  const position = geometry.getAttribute('position');
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // A function of the direction alone, so vertices shared between faces stay together.
    const bump =
      1 +
      0.16 * Math.sin(point.x * 2.9 + phase[0]) * Math.sin(point.y * 3.4 + phase[1]) +
      0.12 * Math.sin(point.z * 4.1 + phase[2]);
    point.multiplyScalar(bump);
    position.setXYZ(i, point.x * stretch[0], point.y * stretch[1], point.z * stretch[2]);
  }
  return geometry;
}

/* ----------------------------------------------------- worlds seen from space */

const WORLD_VERTEX = /* glsl */ `
varying vec3 vDirection;
${GLSL_SKY_PROJECT}
void main() {
	// The fragment shader works in the body's own axes; only the projection needs the world's.
	vDirection = position;
	gl_Position = skyProject( mat3( modelMatrix ) * position );
}
`;

/**
 * Shared by both worlds. The body sits on the local -Z axis, so local +Z is the face turned
 * to the camera, +Y is up on it and +X is right.
 */
const WORLD_COMMON = /* glsl */ `
uniform float uSin;
uniform float uCos;
uniform float uNear;
uniform float uSpread;
uniform vec3 uSunDirection;
uniform float uShow;
uniform float uDetail;
uniform vec3 uNight;
varying vec3 vDirection;
${GLSL_NOISE}
${GLSL_DITHER}

/* Three random numbers for a lattice cell from one scramble: the facets ask for this sixteen times a pixel. */
vec3 cellRandom( vec3 cell ) {
	vec3 p = fract( cell * vec3( 0.3183099, 0.3678794, 0.2718282 ) + vec3( 0.71, 0.113, 0.419 ) ) * 17.0;
	float sum = p.x + p.y + p.z;
	return fract( vec3( p.x * p.y * p.z, p.y * p.z + p.x * 11.0, p.z * p.x + p.y * 13.0 ) * sum );
}

/* Broad, soft patches for the lie of the land: two octaves are plenty for one flat tone per facet. */
float broad( vec3 p ) {
	return skyNoise( p ) * 0.64 + skyNoise( p * 2.07 + vec3( 11.7, 3.1, 5.3 ) ) * 0.36;
}

struct Facet {
	// Where the facet sits on the globe, the way it faces, and a random tone of its own.
	vec3 at;
	vec3 normal;
	float tone;
};

/*
 * Cut the globe into flat facets: every pixel takes on the nearest point of a jittered lattice,
 * so all the pixels around one point share its direction and shade as one flat face. Only the
 * eight nearest cells are searched; where that misses the true nearest point the facet merely
 * gets a different, still straight, edge.
 */
Facet facetAt( vec3 direction, float scale, float tilt ) {
	vec3 p = direction * scale;
	vec3 base = floor( p - 0.5 );
	vec3 best = p;
	vec3 bestRandom = vec3( 0.5 );
	float bestDistance = 1e9;
	for ( int i = 0; i < 8; i ++ ) {
		vec3 cell = base + vec3( float( i & 1 ), float( ( i >> 1 ) & 1 ), float( ( i >> 2 ) & 1 ) );
		vec3 random = cellRandom( cell );
		vec3 point = cell + 0.5 + ( random - 0.5 ) * 0.8;
		vec3 delta = point - p;
		float distance2 = dot( delta, delta );
		if ( distance2 < bestDistance ) {
			bestDistance = distance2;
			best = point;
			bestRandom = random;
		}
	}
	Facet facet;
	facet.at = normalize( best );
	// Knock each face a little out of true, or a lit globe is too smooth to read as faceted.
	facet.normal = normalize( facet.at + ( bestRandom.zxy - 0.5 ) * tilt );
	facet.tone = bestRandom.y;
	return facet;
}

/* Facets sized for the screen: never finer than a tenth of a radian, 9 to 110 pixels across. Two sizes cross-fade. */
Facet facetsFor( vec3 normal, float footprint, float tilt ) {
	const float COARSEST = 0.36;
	float cell = min( max( 0.1, 9.0 * footprint ), 110.0 * footprint );
	float level = clamp( log2( COARSEST / cell ), 0.0, 13.0 );
	float lower = floor( level );
	float blend = uDetail > 0.6 ? smoothstep( 0.5, 1.0, level - lower ) : step( 0.75, level - lower );
	Facet facet = facetAt( normal, exp2( lower ) / COARSEST, tilt );
	if ( blend > 0.0 ) {
		Facet finer = facetAt( normal, exp2( lower + 1.0 ) / COARSEST, tilt );
		facet.at = normalize( mix( facet.at, finer.at, blend ) );
		facet.normal = normalize( mix( facet.normal, finer.normal, blend ) );
		facet.tone = mix( facet.tone, finer.tone, blend );
	}
	return facet;
}

/*
 * One polygonal pit per lattice cell: a ball around a point of the cell, cut by the surface, so
 * pits come in every size up to the ball's. Returns ( floor, inner wall, outer rim ) and the
 * way the wall under this pixel faces.
 */
vec3 pitAt( vec3 direction, float scale, float footprint, float salt, vec3 tangent, vec3 bitangent, out vec3 wall ) {
	vec3 p = direction * scale + salt;
	vec3 cell = floor( p );
	vec3 random = cellRandom( cell );
	// Centre and size keep the whole pit, rim included, inside its own cell.
	float size = 0.11 + 0.12 * fract( random.x * 37.0 + random.z * 17.0 );
	vec3 delta = p - ( cell + 0.3 + 0.4 * random );
	float lift = dot( delta, direction );
	vec3 flatDelta = delta - direction * lift;
	float radius = sqrt( max( size * size - lift * lift, 0.0 ) );
	wall = direction;
	if ( radius < 0.02 ) return vec3( 0.0 );

	// Seven straight walls rather than a circle.
	const float SIDE = 6.2831853 / 7.0;
	float turn = random.x * 6.2831853;
	float angle = atan( dot( flatDelta, bitangent ), dot( flatDelta, tangent ) ) + turn;
	float snapped = ( floor( angle / SIDE ) + 0.5 ) * SIDE - turn;
	vec3 outward = cos( snapped ) * tangent + sin( snapped ) * bitangent;
	float reach = dot( flatDelta, outward ) / ( radius * cos( SIDE * 0.5 ) );
	float soft = footprint * scale / ( radius * cos( SIDE * 0.5 ) );
	float inside = 1.0 - smoothstep( 1.0 - soft, 1.0 + soft, reach );
	float bed = 1.0 - smoothstep( 0.56 - soft, 0.56 + soft, reach );
	float rim = ( 1.0 - inside ) * ( 1.0 - smoothstep( 1.0, 1.3, reach ) );
	wall = normalize( direction * 0.55 - outward * 0.84 );
	return vec3( bed, inside - bed, rim );
}

/* Lay pits of every size that shows over the surface: writes the darkening of the floors and the normal to shade with. */
void pits( vec3 normal, float footprint, float amount, inout vec3 shadeNormal, inout float floors, inout float rims ) {
	// Any steady pair of directions across the surface will do for telling the walls apart.
	vec3 tangent = normalize( cross( normal, vec3( 0.31, 0.92, 0.24 ) ) );
	vec3 bitangent = cross( normal, tangent );
	float scale = 2.3;
	for ( int i = 0; i < 9; i ++ ) {
		if ( i >= 4 && uDetail < 0.6 ) break;
		// Pits under a few pixels across are left out, fading in as they grow.
		float weight = smoothstep( 1.5, 4.5, 0.17 / ( scale * footprint ) ) * amount;
		if ( weight > 0.0 ) {
			vec3 wall;
			vec3 pit = pitAt( normal, scale, footprint, 7.31 * float( i ) + 3.7, tangent, bitangent, wall ) * weight;
			shadeNormal = normalize( mix( shadeNormal, wall, pit.y ) );
			floors = max( floors * ( 1.0 - pit.y ), pit.x );
			rims = max( rims, pit.z );
		}
		scale *= 2.2;
	}
}

/* The globe under this pixel: its outward normal, how much of the pixel it covers and the surface one pixel spans. */
float globe( out vec3 ray, out vec3 normal, out float footprint ) {
	ray = normalize( vDirection );
	float along = - ray.z;
	float coverage = clamp( ( along - uCos ) / max( fwidth( along ), 1e-6 ) + 0.5, 0.0, 1.0 );
	float root = sqrt( max( along * along - uCos * uCos, 0.0 ) );
	normal = normalize( ray * ( along - root ) + vec3( 0.0, 0.0, 1.0 ) );
	// Radians of surface under one pixel: uNear times the pixel's own angle straight below the
	// camera, more towards the limb. Far discs keep one facet size all over (uSpread 1).
	float pixel = length( fwidth( ray ) ) * uNear;
	footprint = clamp( length( fwidth( normal ) ), pixel, pixel * uSpread );
	return coverage;
}

void finish( vec3 shaded, float coverage ) {
	gl_FragColor = vec4( max( shaded, 0.0 ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	// Colour times presence, blended over the sky: the edge is smooth and the body can fade in.
	gl_FragColor *= coverage * uShow;
}
`;

const MOON_WORLD_FRAGMENT = /* glsl */ `
uniform vec3 uGround;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uPit;
${WORLD_COMMON}

void main() {
	vec3 ray;
	vec3 normal;
	float footprint;
	float coverage = globe( ray, normal, footprint );
	if ( coverage <= 0.0 || uShow <= 0.0 ) discard;

	Facet facet = facetsFor( normal, footprint, 0.42 );

	// Broad dark plains and pale highlands, one flat tone to a facet.
	float region = broad( facet.at * 1.7 + 5.0 );
	vec3 albedo = mix( uDark, uGround, smoothstep( 0.38, 0.5, region ) );
	albedo = mix( albedo, uLight, smoothstep( 0.56, 0.7, region ) * 0.7 );
	albedo *= 0.93 + 0.14 * facet.tone;

	vec3 shadeNormal = facet.normal;
	float floors = 0.0;
	float rims = 0.0;
	pits( normal, footprint, 1.0, shadeNormal, floors, rims );
	albedo = mix( albedo, uPit, floors * 0.8 );
	albedo = mix( albedo, uLight, rims * 0.45 );

	float sun = clamp( dot( shadeNormal, uSunDirection ), 0.0, 1.0 );
	// The globe's own shadow: a face tipped towards the sun on the night side stays dark.
	float day = smoothstep( - 0.04, 0.1, dot( normal, uSunDirection ) );
	finish( mix( uNight, albedo, 0.04 + 0.96 * sun * day ), coverage );
}
`;

const MARS_WORLD_FRAGMENT = /* glsl */ `
uniform vec3 uGround;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uSand;
uniform vec3 uCap;
uniform vec3 uAir;
${WORLD_COMMON}

void main() {
	vec3 ray;
	vec3 normal;
	float footprint;
	float coverage = globe( ray, normal, footprint );
	if ( coverage <= 0.0 || uShow <= 0.0 ) discard;

	Facet facet = facetsFor( normal, footprint, 0.26 );

	// Dark basalt country, rust plains and pale dust, one flat tone to a facet.
	float region = broad( facet.at * 1.9 + 3.0 );
	vec3 albedo = mix( uDark, uGround, smoothstep( 0.36, 0.48, region ) );
	albedo = mix( albedo, uLight, smoothstep( 0.55, 0.66, region ) );
	albedo = mix( albedo, uSand, smoothstep( 0.6, 0.78, skyNoise( facet.at * 4.3 + 9.0 ) ) * 0.55 );
	albedo *= 0.94 + 0.12 * facet.tone;

	// A long dry canyon across the face, drawn finer than the facets.
	float across = dot( normal, vec3( 0.119, 0.954, - 0.276 ) ) + 0.13 + ( skyNoise( normal * 8.0 + 2.0 ) - 0.5 ) * 0.045;
	float span = smoothstep( 0.62, 0.86, dot( normal, vec3( 0.29, - 0.19, 0.94 ) ) );
	float width = 0.004 + 0.017 * span * span;
	float bank = max( width * 0.12, footprint * 1.5 );
	albedo = mix( albedo, uDark * 0.6, ( 1.0 - smoothstep( width - bank, width, abs( across ) ) ) * span * 0.85 );

	// Pale caps at both poles, the north one tipped towards the camera, with ragged edges.
	float latitude = dot( facet.at, vec3( - 0.279, 0.898, 0.339 ) ) + ( facet.tone - 0.5 ) * 0.07;
	float cap = max( smoothstep( 0.875, 0.89, latitude ), smoothstep( 0.94, 0.955, - latitude ) );
	albedo = mix( albedo, uCap, cap );

	vec3 shadeNormal = facet.normal;
	float floors = 0.0;
	float rims = 0.0;
	pits( normal, footprint, 0.75 * ( 1.0 - cap ), shadeNormal, floors, rims );
	albedo = mix( albedo, uDark * 0.8, floors * 0.7 );
	albedo = mix( albedo, uLight, rims * 0.35 );

	float sun = clamp( dot( shadeNormal, uSunDirection ), 0.0, 1.0 );
	// Air softens the edge of the night.
	float day = smoothstep( - 0.1, 0.22, dot( normal, uSunDirection ) );
	vec3 shaded = mix( uNight, albedo, 0.05 + 0.95 * sun * day );

	// Dusty air seen edge-on: the limb pales, most on the sunlit side.
	float facing = clamp( dot( normal, - ray ), 0.0, 1.0 );
	float rim = pow( 1.0 - facing, 2.6 );
	shaded = mix( shaded, uAir * ( 0.1 + 0.9 * day ), rim * 0.75 );
	finish( shaded, coverage );
}
`;

/** Largest angular radius a world can be given, degrees: from the ground itself it would be 90. */
const MAX_WORLD_RADIUS = 89;

interface PooledWorld {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  /** Handed out by `add` and not yet disposed. */
  taken: boolean;
  /** The caller wants it drawn. */
  wanted: boolean;
  /** It has been drawn once, so its program is compiled. */
  warm: boolean;
  /** The direction it was last placed at; zero until first placed. */
  readonly direction: THREE.Vector3;
}

export interface SkyBodies {
  readonly group: THREE.Group;
  /**
   * The discs of sky the first two worlds on show cover (unit direction; `w` is the cosine of
   * the angular radius, or 2 for none), kept up to date: the stars go out behind them.
   */
  readonly covers: readonly [THREE.Vector4, THREE.Vector4];
  /** `moons` 0 … 1: how strongly the moons of Mars show. `clear` 0 … 1: how clearly worlds seen from space show. */
  setLook(moons: number, clear: number): void;
  setDetail(detail: number): void;
  setTime(seconds: number): void;
  add(kind: WorldId): SkyBody;
  dispose(): void;
}

export function createSkyBodies(): SkyBodies {
  const group = new THREE.Group();
  group.name = 'sky-bodies';

  /* The moons of Mars. */
  const moonMaterial = new THREE.ShaderMaterial({
    name: 'OutpostMarsMoon',
    vertexShader: BODY_VERTEX,
    fragmentShader: MARS_MOON_FRAGMENT,
    uniforms: {
      uSunDirection: { value: SUN_DIRECTION.clone() },
      // Under the bloom threshold on its own.
      uColor: { value: linear('#fff3e4').multiplyScalar(0.86) },
      uBrightness: { value: 0 },
    },
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const moonGeometries: THREE.BufferGeometry[] = [];
  const moons = MARS_MOONS.map((def) => {
    const geometry = lumpGeometry(def.seed, def.stretch);
    moonGeometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, moonMaterial);
    mesh.name = 'sky-mars-moon';
    mesh.position.copy(skyDirection(def.bearing, def.elevation)).multiplyScalar(DISTANCE);
    mesh.scale.setScalar(DISTANCE * Math.tan(THREE.MathUtils.degToRad(def.radius)));
    mesh.rotation.set(0.5 + def.seed, 0.9, 0.3);
    mesh.frustumCulled = false;
    mesh.renderOrder = SKY_ORDER.moonBehind;
    group.add(mesh);
    return mesh;
  });
  // Drawn once, dark, in the very first frames: the program is then compiled long before Mars.
  let moonsWarm = false;
  let moonsShown = false;
  moons[0].onAfterRender = () => {
    if (moonsWarm) return;
    moonsWarm = true;
    for (const mesh of moons) mesh.visible = moonsShown;
  };

  /* Worlds seen from space. */
  const box = new THREE.BoxGeometry(2, 2, 2);
  const night = linear(PALETTE.skyTop).lerp(linear(PALETTE.skyMid), 0.55);
  const mars = WORLDS.mars.ground;
  const worldUniforms: Record<WorldId, () => Record<string, THREE.IUniform>> = {
    moon: () => ({
      uGround: { value: linear(PALETTE.ground) },
      uDark: { value: linear(PALETTE.groundDark) },
      uLight: { value: linear(PALETTE.groundLight) },
      uPit: { value: linear(PALETTE.crater) },
      uNight: { value: night.clone() },
    }),
    mars: () => ({
      uGround: { value: linear(mars.ground) },
      uDark: { value: linear(mars.rockDark) },
      uLight: { value: linear(mars.groundLight) },
      uSand: { value: linear(mars.sand ?? PALETTE.sand) },
      uCap: { value: linear(PALETTE.hull).lerp(linear(PALETTE.sand), 0.12) },
      uAir: { value: linear(mars.horizon) },
      uNight: { value: linear('#150b0c') },
    }),
  };
  const worldFragments: Record<WorldId, string> = { moon: MOON_WORLD_FRAGMENT, mars: MARS_WORLD_FRAGMENT };

  const pools: Record<WorldId, PooledWorld[]> = { moon: [], mars: [] };
  const worlds: PooledWorld[] = [];
  const covers: [THREE.Vector4, THREE.Vector4] = [new THREE.Vector4(0, 0, 0, 2), new THREE.Vector4(0, 0, 0, 2)];
  let clear = 0;
  let detail = 1;

  const updateCovers = (): void => {
    let used = 0;
    for (let i = 0; i < worlds.length && used < covers.length; i++) {
      const world = worlds[i];
      if (!world.taken || !world.wanted || clear <= 0 || world.direction.lengthSq() === 0) continue;
      const direction = world.direction;
      covers[used++].set(direction.x, direction.y, direction.z, world.material.uniforms.uCos.value as number);
    }
    for (; used < covers.length; used++) covers[used].set(0, 0, 0, 2);
  };

  const refresh = (world: PooledWorld): void => {
    // Not before its owner has said where it hangs.
    const shown = world.taken && world.wanted && world.direction.lengthSq() > 0;
    // Until it has been drawn once it stays in the frame, showing nothing, to get its program compiled.
    world.mesh.visible = shown ? clear > 0 || !world.warm : !world.warm;
    world.material.uniforms.uShow.value = shown ? clear : 0;
    updateCovers();
  };

  const createWorld = (kind: WorldId): PooledWorld => {
    const material = new THREE.ShaderMaterial({
      name: kind === 'moon' ? 'OutpostMoonFromSpace' : 'OutpostMarsFromSpace',
      vertexShader: WORLD_VERTEX,
      fragmentShader: worldFragments[kind],
      uniforms: {
        ...worldUniforms[kind](),
        uSin: { value: 0.01 },
        uCos: { value: 1 },
        uNear: { value: 100 },
        uSpread: { value: 1 },
        uSunDirection: { value: SUN_DIRECTION.clone() },
        uShow: { value: 0 },
        uDetail: { value: detail },
      },
      side: THREE.BackSide,
      ...SKY_FADE_BLENDING,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(box, material);
    mesh.name = `sky-world:${kind}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = SKY_ORDER.world;
    const world: PooledWorld = { mesh, material, taken: false, wanted: false, warm: false, direction: new THREE.Vector3() };
    mesh.onAfterRender = () => {
      if (world.warm) return;
      world.warm = true;
      refresh(world);
    };
    refresh(world);
    group.add(mesh);
    pools[kind].push(world);
    worlds.push(world);
    return world;
  };
  // One of each from the start, so the flight's two are compiled before anyone flies.
  createWorld('moon');
  createWorld('mars');

  const aim = new THREE.Vector3();
  const back = new THREE.Vector3();
  const reference = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const swing = new THREE.Quaternion();
  const inverse = new THREE.Quaternion();

  const place = (world: PooledWorld, direction: Vec3Like, angularRadiusDeg: number): void => {
    aim.set(direction.x, direction.y, direction.z);
    const length = aim.length();
    // A direction of no length, or a size that is not a number, says nothing: keep what it had.
    if (!(length > 1e-9) || !Number.isFinite(length) || !Number.isFinite(angularRadiusDeg)) return;
    aim.divideScalar(length);

    const mesh = world.mesh;
    const first = world.direction.lengthSq() === 0;
    if (first) {
      // First placed: the face turned to the camera stands upright. Straight above or below,
      // "up" on the disc is north.
      if (Math.abs(aim.y) > 0.8) reference.set(0, 0, -1);
      else reference.set(0, 1, 0);
      // Local +Z looks back at the camera, +X is to its right, +Y up.
      back.copy(aim).negate();
      right.crossVectors(aim, reference).normalize();
      up.crossVectors(back, right);
      basis.makeBasis(right, up, back);
      mesh.quaternion.setFromRotationMatrix(basis);
    } else {
      // Moved: carry the same face along by the shortest turn, so it neither spins nor flips.
      swing.setFromUnitVectors(world.direction, aim);
      mesh.quaternion.premultiply(swing).normalize();
    }
    world.direction.copy(aim);

    const radius = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(angularRadiusDeg, 0.01, MAX_WORLD_RADIUS));
    const uniforms = world.material.uniforms;
    const sine = Math.sin(radius);
    uniforms.uSin.value = sine;
    uniforms.uCos.value = Math.cos(radius);
    // Height above the surface in radii: what one pixel's angle spans on the ground straight below.
    uniforms.uNear.value = 1 / sine - 1;
    // A far disc keeps one facet size all over; close up, the ground towards the limb is far coarser per pixel.
    uniforms.uSpread.value = THREE.MathUtils.lerp(1, 64, THREE.MathUtils.smoothstep(angularRadiusDeg, 25, 50));
    inverse.copy(mesh.quaternion).invert();
    (uniforms.uSunDirection.value as THREE.Vector3).copy(SUN_DIRECTION).applyQuaternion(inverse);
    // It was held back until it had a place.
    if (first) refresh(world);
    else updateCovers();
  };

  const release = (world: PooledWorld): void => {
    world.taken = false;
    world.wanted = false;
    world.direction.set(0, 0, 0);
    refresh(world);
  };

  return {
    group,
    covers,
    setLook(moonAmount, clearAmount) {
      moonMaterial.uniforms.uBrightness.value = moonAmount;
      moonsShown = moonAmount > 0.002;
      for (let i = 0; i < moons.length; i++) moons[i].visible = moonsShown || !moonsWarm;

      // Worlds resolve out of the sky early in a blend, so few stars are ever seen through them.
      const next = THREE.MathUtils.smoothstep(clearAmount, 0, 0.6);
      if (next === clear) return;
      clear = next;
      for (let i = 0; i < worlds.length; i++) refresh(worlds[i]);
    },
    setDetail(value) {
      detail = value;
      for (const world of worlds) world.material.uniforms.uDetail.value = value;
    },
    setTime(seconds) {
      // A slow tumble; the facets catch the sun in turn.
      for (let i = 0; i < moons.length; i++) moons[i].rotation.y = 0.9 + seconds * MARS_MOONS[i].spin;
    },
    add(kind) {
      const world = pools[kind].find((entry) => !entry.taken) ?? createWorld(kind);
      world.taken = true;
      world.wanted = true;
      refresh(world);
      let alive = true;
      return {
        object: world.mesh,
        set(direction, angularRadiusDeg) {
          if (alive) place(world, direction, angularRadiusDeg);
        },
        get visible() {
          return alive && world.wanted;
        },
        set visible(value: boolean) {
          if (!alive) return;
          world.wanted = value;
          refresh(world);
        },
        dispose() {
          if (!alive) return;
          alive = false;
          release(world);
        },
      };
    },
    dispose() {
      box.dispose();
      moonMaterial.dispose();
      for (const geometry of moonGeometries) geometry.dispose();
      for (const world of worlds) world.material.dispose();
    },
  };
}

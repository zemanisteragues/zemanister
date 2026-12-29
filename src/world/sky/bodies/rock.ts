/**
 * A rocky world or moon: the moon, Mars, Mercury, Venus under its cloud, the Earth, Pluto and
 * every small moon, all from one shader. The low-poly look is painted: the surface is cut into
 * flat facets whose size follows the size on screen, with polygonal pits; seas, cloud, polar
 * caps, a canyon, dust, air and one heart-shaped plain each sit behind an amount of their own,
 * so a body pays only for what its data asks for.
 */
import * as THREE from 'three';
import type { RockBodyDef } from '../../../types';
import { skyColor } from '../shared';
import { GLSL_BODY } from './common';

/**
 * Where the dark and the pale country of a rocky body fall when its data gives no `country`
 * of its own: the moon's lie of the land, in the body's own colours.
 */
const COUNTRY = { scale: 1.7, offset: 5, dark: [0.38, 0.5], pale: [0.56, 0.7], paleAmount: 0.7 } as const;

/** The axis every rocky body turns about and wears its caps on: tipped towards the camera and a little to the left. */
export const ROCK_POLE: Readonly<THREE.Vector3> = new THREE.Vector3(-0.279, 0.898, 0.339).normalize();

export const ROCK_FRAGMENT = /* glsl */ `
uniform vec3 uGround;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uPit;
uniform vec3 uNight;
uniform float uTilt;
uniform float uPits;
uniform vec2 uCountry;
uniform vec2 uDarkEdge;
uniform vec3 uPaleEdge;
uniform vec3 uSand;
uniform float uSandAmount;
uniform float uCanyon;
uniform vec3 uCap;
uniform vec2 uCaps;
uniform vec3 uAir;
uniform float uAirAmount;
uniform float uAirGlow;
uniform vec3 uSeaDeep;
uniform vec3 uSeaShallow;
uniform float uSeaLevel;
uniform vec3 uCloud;
uniform float uCloudCover;
uniform vec3 uHeart;
uniform float uHeartSize;
uniform mat3 uTurn;
uniform vec3 uSunBody;
${GLSL_BODY}

/* Three random numbers for a lattice cell from one scramble: the facets ask for this sixteen times a pixel. */
vec3 cellRandom( vec3 cell ) {
	vec3 p = fract( cell * vec3( 0.3183099, 0.3678794, 0.2718282 ) + vec3( 0.71, 0.113, 0.419 ) ) * 17.0;
	float sum = p.x + p.y + p.z;
	return fract( vec3( p.x * p.y * p.z, p.y * p.z + p.x * 11.0, p.z * p.x + p.y * 13.0 ) * sum );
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

void main() {
	vec3 ray;
	vec3 normal;
	float footprint;
	float coverage = globe( ray, normal, footprint );
	float glow = uAirGlow > 0.0 ? limbGlow( ray ) * uAirGlow : 0.0;
	if ( ( coverage <= 0.0 && glow <= 0.0 ) || uShow <= 0.0 ) discard;

	vec3 shaded = vec3( 0.0 );
	float alpha = 0.0;
	if ( coverage > 0.0 ) {
		float facing = clamp( dot( normal, - ray ), 0.0, 1.0 );
		// From here on in the body's own axes, which turn with it.
		vec3 view = uTurn * ( - ray );
		normal = uTurn * normal;

		Facet facet = facetsFor( normal, footprint, uTilt );

		// Coasts have finer relief than bare rock. Filter the last islands out on small discs.
		vec3 land = uSeaLevel > 0.0 ? normal : facet.at;
		float region = broad( land * uCountry.x + uCountry.y );
		if ( uSeaLevel > 0.0 && uDetail > 0.6 ) {
			float detail = 1.0 - smoothstep( 0.01, 0.08, footprint );
			region += ( skyFbm( normal * 15.0 ) - 0.5 ) * 0.31 * detail;
		}
		float cover = region;
		float sea = 0.0;
		if ( uSeaLevel > 0.0 ) {
			// Where the lie of the land is low there is sea; what covers the land varies by itself.
			float coast = clamp( footprint * 0.45, 0.002, 0.04 );
			sea = 1.0 - smoothstep( uSeaLevel - coast, uSeaLevel + coast, region );
			cover = skyNoise( normal * 3.1 + 7.0 );
		}
		vec3 albedo = mix( uDark, uGround, smoothstep( uDarkEdge.x, uDarkEdge.y, cover ) );
		albedo = mix( albedo, uLight, smoothstep( uPaleEdge.x, uPaleEdge.y, cover ) * uPaleEdge.z );
		if ( uSandAmount > 0.0 ) albedo = mix( albedo, uSand, smoothstep( 0.6, 0.78, skyNoise( facet.at * 4.3 + 9.0 ) ) * uSandAmount );
		if ( sea > 0.0 ) albedo = mix( albedo, mix( uSeaDeep, uSeaShallow, smoothstep( uSeaLevel - 0.13, uSeaLevel, region ) ), sea );
		// The more a body's facets tip, the more their tones differ.
		float range = 0.0875 + 0.125 * uTilt;
		albedo *= 1.0 - 0.5 * range + range * facet.tone;

		// A long dry canyon across the face, drawn finer than the facets.
		if ( uCanyon > 0.0 ) {
			float across = dot( normal, vec3( 0.119, 0.954, - 0.276 ) ) + 0.13 + ( skyNoise( normal * 8.0 + 2.0 ) - 0.5 ) * 0.045;
			float span = smoothstep( 0.62, 0.86, dot( normal, vec3( 0.29, - 0.19, 0.94 ) ) );
			float width = 0.004 + 0.017 * span * span;
			float bank = max( width * 0.12, footprint * 1.5 );
			albedo = mix( albedo, uDark * 0.6, ( 1.0 - smoothstep( width - bank, width, abs( across ) ) ) * span * uCanyon );
		}

		// One pale heart-shaped plain on the face turned to the camera, with straight facet edges.
		float heart = 0.0;
		if ( uHeartSize > 0.0 ) {
			const vec3 HEART_AT = vec3( 0.2425, - 0.2134, 0.9464 );
			vec3 right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), HEART_AT ) );
			vec2 h = vec2( dot( facet.at, right ), dot( facet.at, cross( HEART_AT, right ) ) ) / ( uHeartSize * 0.88 );
			h.y += 0.12;
			float lobe = h.x * h.x + h.y * h.y - 1.0;
			heart = step( lobe * lobe * lobe, h.x * h.x * h.y * h.y * h.y ) * step( 0.0, dot( facet.at, HEART_AT ) );
			albedo = mix( albedo, uHeart * ( 0.97 + 0.06 * facet.tone ), heart );
		}

		// Pale caps at both poles, with ragged edges.
		float cap = 0.0;
		if ( min( uCaps.x, uCaps.y ) <= 1.0 ) {
			float latitude = dot( facet.at, vec3( - 0.279, 0.898, 0.339 ) ) + ( facet.tone - 0.5 ) * 0.07;
			cap = max( smoothstep( uCaps.x, uCaps.x + 0.015, latitude ), smoothstep( uCaps.y, uCaps.y + 0.015, - latitude ) );
			albedo = mix( albedo, uCap, cap );
		}

		vec3 shadeNormal = facet.normal;
		// Water lies flatter than land.
		if ( sea > 0.0 ) shadeNormal = normalize( mix( facet.normal, normal, 0.95 * sea ) );
		float floors = 0.0;
		float rims = 0.0;
		float pitted = uPits * ( 1.0 - cap ) * ( 1.0 - sea ) * ( 1.0 - 0.85 * heart );
		if ( pitted > 0.0 ) {
			pits( normal, footprint, pitted, shadeNormal, floors, rims );
			// A world with fewer pits has shallower ones: paler floors, softer rims.
			albedo = mix( albedo, uPit, floors * ( 0.4 + 0.4 * uPits ) );
			albedo = mix( albedo, uLight, rims * ( 0.05 + 0.4 * uPits ) );
		}

		// Sheared cloud bands curl over both land and water.
		float cloud = 0.0;
		if ( uCloudCover > 0.0 ) {
			float warp = broad( normal * 2.5 + 31.0 ) - 0.5;
			vec3 drift = normal * vec3( 3.5, 10.0, 3.5 ) + vec3( warp * 3.2, warp * 2.0, - warp * 3.2 ) + 13.0;
			float swirl = broad( drift );
			if ( uDetail > 0.6 ) swirl += ( skyFbm( drift * 4.7 ) - 0.5 ) * 0.52 * ( 1.0 - smoothstep( 0.02, 0.07, footprint ) );
			// As much of the globe as the cover says: the noise is spread about a half.
			float edge = 0.79 - 0.46 * uCloudCover;
			cloud = smoothstep( edge - 0.11, edge + 0.12, swirl ) * 0.96;
			albedo = mix( albedo, uCloud * ( 0.76 + 0.37 * swirl ), cloud );
			shadeNormal = normalize( mix( shadeNormal, normal, cloud ) );
		}

		float sun = clamp( dot( shadeNormal, uSunBody ), 0.0, 1.0 );
		// The globe's own shadow: a face tipped towards the sun on the night side stays dark.
		// Air softens the edge of the night and lifts what is left of the dark.
		float day = smoothstep( - 0.04 - 0.08 * uAirAmount, 0.1 + 0.16 * uAirAmount, dot( normal, uSunBody ) );
		float ambient = 0.04 + uAirAmount / 75.0;
		float lit = ambient + ( 1.0 - ambient ) * sun * day;
		shaded = mix( uNight, albedo, lit );

		// The sun glancing off open water.
		if ( sea > 0.0 ) {
			vec3 halfway = normalize( uSunBody + view );
			float glint = pow( max( dot( normal, halfway ), 0.0 ), 64.0 );
			shaded += vec3( 0.66, 0.79, 1.0 ) * glint * day * sea * ( 1.0 - cloud );
		}

		// Air seen edge-on: the limb pales, most on the sunlit side.
		if ( uAirAmount > 0.0 ) {
			float sunHeight = dot( normal, uSunBody );
			float twilight = smoothstep( -0.28, 0.18, sunHeight );
			float depth = slantDepth( facing ) * uAirAmount;
			vec3 scatter = uAir * ( 0.09 + twilight * 1.35 );
			scatter += vec3( 0.55, 0.18, 0.04 ) * exp( -85.0 * sunHeight * sunHeight );
			shaded = mix( shaded, scatter, depth );
		}

		shaded = sink( skyCeiling( shaded ) );
		// In a day sky only the lit side shows; the rest is simply sky.
		shaded = mix( shaded, sink( skyCeiling( albedo ) ), uDaylight );
		alpha = coverage * mix( 1.0, lit, uDaylight );
	}

	if ( glow > 0.0 ) {
		// The glow of air past the limb, laid under the globe: over a dark sky it adds, over a
		// pale one it can never come out brighter than the air's own colour.
		float under = glow * ( 1.0 - coverage );
		float total = alpha + under;
		shaded = ( shaded * alpha + skyCeiling( uAir ) * under ) / max( total, 1e-5 );
		alpha = total;
	}
	finish( shaded, alpha );
}
`;

export function rockUniforms(): Record<string, THREE.IUniform> {
  return {
    uGround: { value: new THREE.Color() },
    uDark: { value: new THREE.Color() },
    uLight: { value: new THREE.Color() },
    uPit: { value: new THREE.Color() },
    uNight: { value: new THREE.Color() },
    uTilt: { value: 0.3 },
    uPits: { value: 1 },
    // The lie of the land: the size of its patches and where the pattern is cut from; the lie
    // (0 … 1) over which dark country gives way to the mid tone; and over which that gives way
    // to pale country, with how pale.
    uCountry: { value: new THREE.Vector2(COUNTRY.scale, COUNTRY.offset) },
    uDarkEdge: { value: new THREE.Vector2(COUNTRY.dark[0], COUNTRY.dark[1]) },
    uPaleEdge: { value: new THREE.Vector3(COUNTRY.pale[0], COUNTRY.pale[1], COUNTRY.paleAmount) },
    uSand: { value: new THREE.Color() },
    uSandAmount: { value: 0 },
    uCanyon: { value: 0 },
    uCap: { value: new THREE.Color() },
    uCaps: { value: new THREE.Vector2(2, 2) },
    uAir: { value: new THREE.Color() },
    uAirAmount: { value: 0 },
    uAirGlow: { value: 0 },
    uSeaDeep: { value: new THREE.Color() },
    uSeaShallow: { value: new THREE.Color() },
    uSeaLevel: { value: 0 },
    uCloud: { value: new THREE.Color() },
    uCloudCover: { value: 0 },
    uHeart: { value: new THREE.Color() },
    uHeartSize: { value: 0 },
    uTurn: { value: new THREE.Matrix3() },
    uSunBody: { value: new THREE.Vector3(0, 0, 1) },
  };
}

const color = (uniform: THREE.IUniform): THREE.Color => uniform.value as THREE.Color;

/** Write a body's data into a set of uniforms: every feature it leaves out is switched off. */
export function configureRock(u: Record<string, THREE.IUniform>, def: RockBodyDef): void {
  skyColor(def.ground, color(u.uGround));
  skyColor(def.dark, color(u.uDark));
  skyColor(def.light, color(u.uLight));
  skyColor(def.pit, color(u.uPit));
  skyColor(def.night, color(u.uNight));
  u.uTilt.value = def.facetTilt ?? 0.3;
  u.uPits.value = def.pits ?? 1;
  const country = def.country;
  (u.uCountry.value as THREE.Vector2).set(country?.scale ?? COUNTRY.scale, country?.offset ?? COUNTRY.offset);
  const dark = country?.dark ?? COUNTRY.dark;
  const pale = country?.pale ?? COUNTRY.pale;
  (u.uDarkEdge.value as THREE.Vector2).set(dark[0], dark[1]);
  (u.uPaleEdge.value as THREE.Vector3).set(pale[0], pale[1], country?.paleAmount ?? COUNTRY.paleAmount);
  if (def.sand) skyColor(def.sand.color, color(u.uSand));
  u.uSandAmount.value = def.sand?.amount ?? 0;
  u.uCanyon.value = def.canyon ?? 0;
  if (def.caps) skyColor(def.caps.color, color(u.uCap));
  (u.uCaps.value as THREE.Vector2).set(def.caps?.north ?? 2, def.caps?.south ?? 2);
  if (def.air) skyColor(def.air.color, color(u.uAir));
  u.uAirAmount.value = def.air?.amount ?? 0;
  u.uAirGlow.value = def.air?.glow ?? 0;
  if (def.sea) {
    skyColor(def.sea.deep, color(u.uSeaDeep));
    skyColor(def.sea.shallow, color(u.uSeaShallow));
  }
  u.uSeaLevel.value = def.sea?.level ?? 0;
  if (def.clouds) skyColor(def.clouds.color, color(u.uCloud));
  u.uCloudCover.value = def.clouds?.cover ?? 0;
  if (def.heart) skyColor(def.heart.color, color(u.uHeart));
  u.uHeartSize.value = def.heart?.size ?? 0;
  (u.uTurn.value as THREE.Matrix3).identity();
}

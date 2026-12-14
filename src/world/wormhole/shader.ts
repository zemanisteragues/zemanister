/**
 * The one shader of the wormhole: the glass ball of a mouth and the inside of the throat, in
 * one program. (A wormhole is drawn as a ball of glass with another sky in it: that is how a
 * certain film showed one, and how the physics says it would look. Built here from the idea
 * alone: nothing of the film's own is used.)
 *
 * WHY ONE PROGRAM. A shader program is linked on its first draw, and that is a stall of a
 * tenth of a second and more. The mouth is drawn from the world's first frame, so the world's
 * load links it; the throat's shell is first drawn in the middle of a passage, with the
 * visitor flying. Both therefore use this one source with the same material options
 * (`makeWormholeMaterial`), and a uniform says which picture is wanted: three then gives both
 * materials the one program, and the shell's first draw links nothing.
 *
 * THE MOUTH (`uMode` 0). Per pixel, rho runs from 0 in the middle of the ball's disc to 1 at
 * its limb, whatever side it is seen from:
 *   rho < 0.88   the far sky. The line of sight to the ball's middle is turned away from
 *                itself by 150 degrees x rho, towards the pixel, and then by a fixed matrix
 *                (`uTurn`) that puts the far body in the middle for whoever looks from the
 *                lip. So the whole far sky is in the glass, the far body in its middle, and it
 *                swims as the visitor drives round the ball. Black, hashed stars, and the far
 *                body by its painter.
 *   0.88         a thin bright seam.
 *   0.88 … 1     this world's own stars, squeezed into arcs round the glass, with a glint
 *                towards the sun.
 * `uOpen` (0 … 1): at 0 the glass is dark with a dim seam. `uFlood` (0 … 1): the seam's light
 * spreads over the whole ball: the way in.
 *
 * THE THROAT (`uMode` 1). The shell is a ball round the hang point with the camera inside it.
 * Per pixel the eye ray meets a tube about the throat's axis: starlight drawn out along it and
 * streaming astern, tinted from the near world's sky to the far one's, the tube's middle bent
 * aside the further along it is. Astern hangs the world left behind (its painter); ahead, in a
 * round window that is the far end, the far sky with the far body (its painter). In the exit
 * the window opens until it is all round, and a deck comes up under the wheels. `uEnds.z` is
 * a white glare over all of it (the light the rover comes in by) and `uEnds.w` its brightness
 * (the stills of reduced motion fade by it).
 *
 * THE PAINTERS. Two, for the two worlds this wormhole joins, both in the program: a black
 * hole (a round shadow, a thin bright ring, a tilted disc whose far side is lifted over the
 * top by one bend of the ray: the arithmetic of src/world/sky/bodies/hole.ts, with plainer
 * lanes) and a banded giant with one ring (src/world/sky/bodies/gas.ts, without its storm,
 * wisps and shadows). `uFar` picks the far body's (0 the hole, 1 the giant); the near body is
 * the other. Their colours are the two worlds' own `sky.space`: no texture anywhere.
 *
 * RULES. The vertex stage joins the bend (src/render/bend.ts), so a mouth leans with its
 * world's picture; the picture inside it is reckoned from where the ball stands. Every
 * derivative is taken outside a branch on a pixel's own values. Nothing here allocates: the
 * uniforms are made once and written to. UNDER A SHIP that climbs or lands, the mouth's world
 * is drawn `zemanisterSunk` off its own place (contract/space.ts; zero at every other time)
 * and the ball with it, while `uCenter` and the deck's height stay where the ball stands: so
 * wherever the fragment stage measures from the camera to one of those, it takes the camera
 * less that vector. The eye's ray to a fragment needs nothing: both of its ends are as drawn.
 * With the vector zero the program is what it was, bit for bit.
 *
 * DEBUG: `wormholeLinked(renderer)` says whether the program linked (false: the passage goes
 * dark). The program is named 'wormhole' in `renderer.info.programs`.
 */
import * as THREE from 'three';
import { SUNK_UNIFORM } from '../../contract/space';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';
import type { SkyBodyDef, WorldDef } from '../../types';
import { GLSL_NOISE, SUN_DIRECTION, skyColor } from '../sky/shared';
import { DEG, MOUTH, lerp } from './plan';

/** The material's name, which three gives the program. */
export const PROGRAM = 'wormhole';

/** A number as a GLSL float. */
const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

const VERTEX = /* glsl */ `
varying vec3 vWorld;
${BEND_PARS}
void main() {
	vec4 world = modelMatrix * vec4( position, 1.0 );
	// Where it stands, not where it is drawn: the picture is reckoned from the ball as it stands.
	vWorld = world.xyz;
	gl_Position = projectionMatrix * zemanisterBent( viewMatrix * world );
}
`;

const FRAGMENT = /* glsl */ `
uniform float uMode;
uniform vec3 uCenter;
uniform float uRadius;
uniform mat3 uTurn;
uniform float uFar;
uniform vec2 uSize;
uniform float uStars;
uniform vec3 uSeam;
uniform vec3 uGlint;
uniform vec3 uTintFar;
uniform vec3 uSun;
uniform float uOpen;
uniform float uFlood;
uniform vec3 uHoleRing;
uniform vec3 uHoleHot;
uniform vec3 uHoleCool;
uniform vec2 uHoleDisc;
uniform vec3 uHolePole;
uniform float uHoleBeam;
uniform vec3 uGasDeep;
uniform vec3 uGasMid;
uniform vec3 uGasBright;
uniform vec3 uGasPale;
uniform vec3 uGasNight;
uniform float uGasBands;
uniform vec3 uGasPole;
uniform vec3 uGasRing;
uniform vec2 uGasRings;
uniform vec4 uFlow;
uniform vec4 uEnds;
uniform vec4 uDeck;
uniform vec3 uDeckPaint;
uniform vec3 uDeckLight;
// Where a ship's climb or landing has this world drawn off its own place; zero at every other time.
uniform vec3 zemanisterSunk;
varying vec3 vWorld;
${GLSL_NOISE}

const float SEAM = ${f(MOUTH.seam)};
// Starlight is a little blue of white.
const vec3 STARLIGHT = vec3( 0.86, 0.9, 1.0 );
// Where a giant's sun stands, in its own frame: up and to the right of the eye, so a sliver of night shows on its left.
const vec3 BODY_SUN = vec3( 0.58, 0.33, 0.74 );

/* Hashed stars in the direction \`dir\`; \`pixel\` is the angle one pixel spans there. A star narrower than a pixel melts away instead of twinkling. */
float whStars( vec3 dir, float pixel ) {
	float sum = 0.0;
	for ( int i = 0; i < 3; i ++ ) {
		float layer = float( i );
		if ( layer < uStars ) {
			float scale = 13.0 + 10.0 * layer;
			vec3 q = dir * scale + vec3( 7.3, 1.9, 4.1 ) * layer;
			vec3 cell = floor( q );
			float h = skyHash( cell );
			if ( h > 0.84 ) {
				vec3 spot = vec3( skyHash( cell + 3.1 ), skyHash( cell + 5.7 ), skyHash( cell + 9.2 ) ) - 0.5;
				float d = length( fract( q ) - 0.5 - spot * 0.5 );
				float span = pixel * scale;
				float size = 0.07 + 0.08 * skyHash( cell + 1.7 );
				sum += ( 0.3 + 0.7 * ( h - 0.84 ) / 0.16 ) * ( 1.0 - smoothstep( size, size + max( span, 0.03 ), d ) ) * ( 1.0 - smoothstep( 0.35, 1.0, span ) );
			}
		}
	}
	return sum;
}

/*
 * The hole's disc at a point of its plane (given from the hole, in shadow radii), as its light
 * leaves along \`heading\`: colour, and in alpha how solid the disc is there. \`blur\` is the
 * distance one pixel spans.
 */
vec4 whDisc( vec3 at, vec3 heading, float blur ) {
	float r = length( at );
	float w = clamp( blur, 0.012, 0.4 * ( uHoleDisc.y - uHoleDisc.x ) );
	float band = clamp( ( r - uHoleDisc.x ) / w + 0.5, 0.0, 1.0 ) * clamp( ( uHoleDisc.y - r ) / w + 0.5, 0.0, 1.0 );
	if ( band <= 0.0 ) return vec4( 0.0 );
	float s = clamp( ( r - uHoleDisc.x ) / ( uHoleDisc.y - uHoleDisc.x ), 0.0, 1.0 );
	// Lanes drawn out round the hole; they melt where a pixel is wider than they are.
	float lanes = mix( 0.5, skyNoise( at / r * 1.9 + uHolePole * ( r * 7.0 ) ), 1.0 - smoothstep( 0.03, 0.12, w ) );
	lanes = smoothstep( 0.18, 0.82, lanes );
	// Hot and bright at the inner edge, cooling and thinning outwards.
	float heat = pow( 1.0 - s, 2.4 );
	vec3 color = mix( uHoleCool * 0.9, uHoleHot * mix( 0.42, 0.8, heat * heat ), heat );
	float power = 0.26 + 0.74 * lanes;
	// The side turning towards the eye is the brighter.
	vec3 turning = cross( uHolePole, at );
	float doppler = 1.0 + uHoleBeam * dot( turning / max( length( turning ), 1e-5 ), - heading );
	power *= clamp( doppler * doppler, 0.3, 1.9 );
	float solid = ( 0.55 + 0.45 * lanes ) * ( 1.0 - smoothstep( 0.42, 1.0, s ) );
	return vec4( color * power, clamp( solid * 2.4, 0.0, 1.0 ) * band );
}

/*
 * A black hole one unit away on -Z, its shadow \`sine\` in radius there: colour times cover,
 * and cover. \`pixel\` is the angle one pixel spans.
 */
vec4 whHole( vec3 ray, float sine, float pixel ) {
	float along = - ray.z;
	float off = sqrt( max( 1.0 - along * along, 0.0 ) );
	// How near this ray passes the hole, in shadow radii.
	float pass = ( along > 0.0 ? off : 1.0 ) / sine;
	float passBlur = pixel * max( along, 0.0 ) / sine;
	// Straight to the disc's plane: the near side, in front of the hole.
	float tilt = dot( ray, uHolePole );
	float reach = abs( tilt ) > 1e-5 ? - uHolePole.z / tilt : - 1.0;
	vec3 front = ( ray * reach + vec3( 0.0, 0.0, 1.0 ) ) / sine;
	float frontBlur = pixel * abs( reach ) / ( max( abs( tilt ), 1e-4 ) * sine );
	// Past the hole: bent towards it where the ray comes closest, then on to the plane behind.
	vec3 closest = ray * along;
	vec3 toHole = vec3( 0.0, 0.0, - 1.0 ) - closest;
	float sixth = pass * pass * pass;
	sixth *= sixth;
	float bend = min( 2.6, 0.77 / max( pass, 1e-3 ) + 1.25 / max( sixth, 1e-4 ) );
	vec3 bent = ray * cos( bend ) + ( toHole / max( off, 1e-5 ) ) * sin( bend );
	float tilt2 = dot( bent, uHolePole );
	float reach2 = abs( tilt2 ) > 1e-5 ? dot( toHole, uHolePole ) / tilt2 : - 1.0;
	if ( reach2 > - 0.01 ) reach2 = max( reach2, 0.0 );
	vec3 back = ( closest + bent * reach2 + vec3( 0.0, 0.0, 1.0 ) ) / sine;
	float backBlur = pixel * ( along + abs( reach2 ) ) / ( max( abs( tilt2 ), 1e-4 ) * sine );

	vec4 sum = vec4( 0.0 );
	if ( along > 0.0 ) {
		// Behind the hole: the far side of the disc, lifted into view.
		bool before = reach > 0.0 && reach < along;
		if ( pass >= 1.0 && reach2 >= 0.0 && ! before ) {
			vec4 lifted = whDisc( back, bent, backBlur );
			sum = vec4( lifted.rgb * lifted.a, lifted.a );
		}
		// Light that has been all the way round: a thin ring just outside the shadow.
		float thin = min( 0.022, 0.006 * max( along, 0.05 ) / sine );
		float width = max( thin, passBlur * 1.3 );
		float away = ( pass - 1.0 - 1.8 * thin ) / width;
		vec2 outward = ray.xy / max( length( ray.xy ), 1e-5 );
		float doppler = 1.0 + uHoleBeam * 0.8 * ( uHolePole.x * outward.y - uHolePole.y * outward.x );
		float ring = exp( - away * away ) * ( thin / width ) * doppler;
		sum += vec4( uHoleRing * ring, min( ring, 1.0 ) * ( 1.0 - sum.a ) );
		// The shadow itself.
		float shadow = clamp( ( 1.0 - pass ) / max( passBlur, 1e-5 ) + 0.5, 0.0, 1.0 );
		sum = sum * ( 1.0 - shadow ) + vec4( 0.0, 0.0, 0.0, shadow );
	}
	// In front of it all: the near side of the disc, seen straight.
	if ( reach > 0.0 && ( along <= 0.0 || reach < along ) ) {
		vec4 near = whDisc( front, ray, frontBlur );
		sum = vec4( near.rgb * near.a, near.a ) + sum * ( 1.0 - near.a );
	}
	return sum;
}

/*
 * A banded giant one unit away on -Z, its globe \`sine\` in radius there, with one ring in the
 * plane through its middle: colour times cover, and cover.
 */
vec4 whGiant( vec3 ray, float sine, float pixel ) {
	float cosine = sqrt( max( 1.0 - sine * sine, 0.0 ) );
	float along = - ray.z;
	float cover = clamp( ( along - cosine ) / max( pixel * sine, 1e-6 ) + 0.5, 0.0, 1.0 );
	float root = sqrt( max( along * along - cosine * cosine, 0.0 ) );
	// The ring: where this ray meets its plane, and how far from the axis in globe radii.
	float tilt = dot( ray, uGasPole );
	float reach = abs( tilt ) > 1e-5 ? - uGasPole.z / tilt : - 1.0;
	vec3 onPlane = ray * reach + vec3( 0.0, 0.0, 1.0 );
	float radius = length( onPlane ) / sine;
	float blur = pixel * abs( reach ) / ( max( abs( tilt ), 1e-4 ) * sine );
	float w = clamp( blur, 0.004, 0.5 * abs( uGasRings.y - uGasRings.x ) );
	float ring = reach > 0.0 ? clamp( ( radius - uGasRings.x ) / w + 0.5, 0.0, 1.0 ) * clamp( ( uGasRings.y - radius ) / w + 0.5, 0.0, 1.0 ) : 0.0;
	ring *= 0.8 * ( 0.55 + 0.45 * skyNoise( vec3( radius * 23.0, 7.3, 1.7 ) ) );
	// Nearer than the globe's surface along this ray, or behind it?
	bool ringFront = cover <= 0.0 || reach < along - root;

	vec3 globe = vec3( 0.0 );
	if ( cover > 0.0 ) {
		vec3 normal = normalize( ray * ( along - root ) + vec3( 0.0, 0.0, 1.0 ) );
		float latitude = dot( normal, uGasPole );
		// Bands follow latitude, pushed about a little, in a few flat tones with soft joins.
		float flow = skyNoise( normal * 1.6 + uGasPole * ( latitude * 3.0 ) + 4.0 );
		float coordinate = latitude * uGasBands * 0.55 + ( flow - 0.5 ) * 0.5;
		float band = 0.5 + 0.5 * sin( coordinate * 3.14159 + 1.2 * sin( coordinate * 1.13 ) );
		float steps = band * 4.0;
		float tone = ( floor( steps ) + smoothstep( 0.3, 0.7, fract( steps ) ) ) / 4.0;
		vec3 color = mix( uGasDeep, uGasMid, smoothstep( 0.0, 0.5, tone ) );
		color = mix( color, uGasBright, smoothstep( 0.45, 1.0, tone ) );
		color = mix( color, uGasPale, 0.5 * smoothstep( 0.82, 1.0, tone ) );
		// Dusky poles, and a night side.
		color = mix( color, uGasDeep, smoothstep( 0.72, 0.98, abs( latitude ) ) * 0.8 );
		float sun = dot( normal, BODY_SUN );
		globe = mix( uGasNight, color * ( 0.5 + 0.5 * clamp( sun, 0.0, 1.0 ) ), smoothstep( - 0.06, 0.2, sun ) );
	}
	// Back to front: the far half of the ring, the globe, the near half.
	vec4 sum = vec4( 0.0 );
	if ( ring > 0.0 && ! ringFront ) sum = vec4( uGasRing * ring, ring );
	sum = vec4( globe * cover, cover ) + sum * ( 1.0 - cover );
	if ( ring > 0.0 && ringFront ) sum = vec4( uGasRing * ring, ring ) + sum * ( 1.0 - ring );
	return sum;
}

/* One of the two bodies (0 the hole, 1 the giant), hanging on -Z of \`dir\`'s frame. */
vec4 whBody( float kind, vec3 dir, float sine, float pixel ) {
	if ( kind < 0.5 ) return whHole( dir, sine, pixel );
	return whGiant( dir, sine, pixel );
}

/* The glass ball of a mouth. */
vec3 whMouth( vec3 ray ) {
	// (From the camera as it stands to the ball's own place: see UNDER A SHIP in the header.)
	vec3 toMiddle = uCenter - ( cameraPosition - zemanisterSunk );
	float range = max( length( toMiddle ), 1e-3 );
	vec3 axis = toMiddle / range;
	// From the ball's middle to the ray where it passes nearest: 0 in the middle of the disc, the radius at the limb.
	vec3 nearest = ray * dot( toMiddle, ray ) - toMiddle;
	float rho = min( length( nearest ) / uRadius, 1.0 );
	vec3 level = nearest - axis * dot( nearest, axis );
	vec3 aside = level / max( length( level ), 1e-4 );
	// Through the glass: the line of sight turned away from itself, towards the pixel, and into the far sky's frame.
	float turn = radians( ${f(MOUTH.turn)} ) * rho;
	vec3 through = uTurn * ( axis * cos( turn ) + aside * sin( turn ) );
	float throughPixel = length( fwidth( through ) );
	// Round the glass: this world's own sky, as it stands at the limb and squeezed hard towards the seam.
	float rim = clamp( ( rho - SEAM ) / ( 1.0 - SEAM ), 0.0, 1.0 );
	float limb = asin( min( uRadius / range, 1.0 ) );
	float wrap = limb + radians( 220.0 ) * ( 1.0 - rim ) * ( 1.0 - rim );
	vec3 about = axis * cos( wrap ) + aside * sin( wrap );
	float aboutPixel = length( fwidth( about ) );
	float edge = max( fwidth( rho ), 1e-4 );

	vec3 color;
	if ( rho < SEAM ) {
		vec4 body = whBody( uFar, through, uSize.x, throughPixel );
		color = STARLIGHT * whStars( through, throughPixel ) * ( 1.0 - body.a ) + body.rgb;
	} else {
		color = STARLIGHT * whStars( about, aboutPixel );
		vec3 sunward = uSun - axis * dot( uSun, axis );
		float glint = pow( max( dot( aside, sunward / max( length( sunward ), 1e-4 ) ), 0.0 ), 10.0 );
		color += uGlint * ( glint * rim * ( 1.0 - rim ) * 3.2 );
	}
	// The glass itself: a sheen that grows to the limb.
	color += uGlint * ( 0.05 * pow( rho, 6.0 ) );
	// Shut, it is dark glass with a dim seam.
	color *= mix( 0.06, 1.0, uOpen );
	float width = max( 0.012, edge * 1.2 );
	float away = ( rho - SEAM ) / width;
	color += uSeam * ( exp( - away * away ) * ( 0.012 / width ) * mix( 0.16, 1.0, uOpen ) );
	// The way in: the seam's light spreads over the whole ball.
	float spread = clamp( ( uFlood * 1.9 - abs( rho - SEAM ) ) / 0.25, 0.0, 1.0 );
	return mix( color, uSeam, spread );
}

/* The inside of the throat. */
vec3 whThroat( vec3 ray ) {
	float pixel = length( fwidth( ray ) );
	// The far end's frame: it lies on -Z there, and the world left behind on +Z.
	vec3 dir = uTurn * ray;
	vec3 eye = uTurn * ( cameraPosition - zemanisterSunk - uCenter );
	// The tube, about that frame's z. (A lens that has strayed outside it is reckoned as just inside.)
	vec2 start = eye.xy;
	float stray = length( start );
	if ( stray > 0.9 * uRadius ) start *= 0.9 * uRadius / stray;
	float a = dot( dir.xy, dir.xy );
	float b = dot( start, dir.xy );
	float c = dot( start, start ) - uRadius * uRadius;
	float t = a > 1e-6 ? ( - b + sqrt( max( b * b - a * c, 0.0 ) ) ) / a : 1e5;
	// Metres ahead of the hang point at which the ray meets the wall.
	float s = - ( eye.z + dir.z * t );
	// The tube's middle is bent aside the further along it is: met again where the bend has it.
	vec2 lean = vec2( cos( uFlow.w ), sin( uFlow.w ) ) * uFlow.z;
	float bowed = min( abs( s ), 150.0 );
	vec2 moved = start - lean * ( bowed * bowed );
	float b2 = dot( moved, dir.xy );
	float c2 = dot( moved, moved ) - uRadius * uRadius;
	if ( c2 < 0.0 && a > 1e-6 ) {
		t = ( - b2 + sqrt( max( b2 * b2 - a * c2, 0.0 ) ) ) / a;
		s = - ( eye.z + dir.z * t );
	} else {
		moved = start;
	}
	vec2 wall = moved + dir.xy * t;
	vec2 around = wall / max( length( wall ), 1e-4 );
	// Starlight drawn out along the tube and streaming astern: what is here was further ahead a moment ago.
	float run = s + uFlow.x;
	// What one pixel spans on the wall, metres: streaks finer than that melt away.
	float grain = pixel * t;
	float lane = skyNoise( vec3( around * 5.0, run * 0.012 ) );
	float fine = skyNoise( vec3( around * 23.0 + 5.0, run * 0.05 ) );
	float spark = skyNoise( vec3( around * 61.0 - 3.0, run * 0.11 ) );
	float streak = smoothstep( 0.6, 0.9, fine ) * ( 0.35 + 0.65 * lane ) * ( 1.0 - smoothstep( 0.5, 2.0, grain ) )
		+ 0.7 * smoothstep( 0.72, 0.95, spark ) * ( 1.0 - smoothstep( 0.2, 0.8, grain ) );
	// The near world's tint astern, the far one's ahead, and more of the far one as the passage goes on.
	vec3 tint = mix( uGlint, uTintFar, clamp( uDeck.z + s / 260.0, 0.0, 1.0 ) );
	vec3 color = tint * ( ( 0.035 + 1.5 * streak ) * uFlow.y * exp( - t / 140.0 ) );

	// The far end: a round window on the far sky, where the bent tube leads.
	vec3 seen = normalize( vec3( dir.xy - lean * ( 120.0 * max( - dir.z, 0.0 ) ), dir.z ) );
	float ahead = acos( clamp( - seen.z, - 1.0, 1.0 ) );
	float soft = max( 0.012, pixel * 1.5 );
	float window = 1.0 - smoothstep( uEnds.x - soft, uEnds.x, ahead );
	if ( window > 0.0 ) {
		vec4 body = whBody( uFar, seen, uSize.x, pixel );
		color = mix( color, STARLIGHT * whStars( seen, pixel ) * ( 1.0 - body.a ) + body.rgb, window );
	}
	float lip = ( ahead - uEnds.x ) / max( 0.006 + 0.02 * uEnds.x, pixel * 1.3 );
	color += uSeam * exp( - lip * lip );

	// Astern: the world left behind.
	if ( uEnds.y > 0.0 && dir.z > - 0.3 ) {
		vec4 left = whBody( 1.0 - uFar, vec3( - dir.x, dir.y, - dir.z ), uSize.y, pixel );
		color = mix( color, left.rgb + color * ( 1.0 - left.a ), uEnds.y * ( 1.0 - window ) );
	}

	// The far deck, coming up under the wheels: a strip along the throat with a row of lights a metre inside each edge.
	if ( uDeck.x > 0.0 && ray.y < - 1e-3 ) {
		float fall = ( uDeck.y - ( cameraPosition.y - zemanisterSunk.y ) ) / ray.y;
		if ( fall > 0.0 ) {
			vec3 at = uTurn * ( cameraPosition - zemanisterSunk + ray * fall - uCenter );
			float across = abs( at.x );
			float cover = ( 1.0 - smoothstep( uDeck.w - 0.15, uDeck.w, across ) ) * ( 1.0 - smoothstep( 28.0, 44.0, abs( at.z ) ) );
			if ( cover > 0.0 ) {
				vec3 deck = uDeckPaint * ( 0.62 + 0.1 * skyNoise( vec3( at.x * 0.9, 0.0, at.z * 0.9 ) ) );
				float row = ( across - uDeck.w + 1.0 ) / 0.07;
				float dash = step( abs( fract( at.z / 4.0 ) - 0.5 ), 0.075 );
				deck += uDeckLight * ( exp( - row * row ) * dash );
				color = mix( color, deck, cover * uDeck.x );
			}
		}
	}

	// The light the rover came in by, and the dark the stills come out of.
	return mix( color, vec3( 1.0 ), uEnds.z ) * uEnds.w;
}

void main() {
	vec3 ray = normalize( vWorld - cameraPosition );
	vec3 color;
	if ( uMode < 0.5 ) color = whMouth( ray );
	else color = whThroat( ray );
	gl_FragColor = vec4( max( color, 0.0 ), 1.0 );
	#include <colorspace_fragment>
}
`;

/** The uniforms of the program. Each material has its own set: the mouth's and the shell's show different pictures. */
export interface WormholeUniforms {
  [name: string]: THREE.IUniform;
  /** 0: the mouth. 1: the throat. */
  uMode: { value: number };
  /** The ball's middle; the throat's hang point. Scene coordinates. */
  uCenter: { value: THREE.Vector3 };
  /** The ball's radius; the tube's. */
  uRadius: { value: number };
  /** From the scene's axes to the frame the far body hangs in (it is on -Z there): see `frameTowards`. */
  uTurn: { value: THREE.Matrix3 };
  /** The far body's painter: 0 the hole, 1 the giant. The near body's is the other. */
  uFar: { value: number };
  /** Sine of the far body's radius (a hole's shadow, a giant's globe), and of the near body's. */
  uSize: { value: THREE.Vector2 };
  /** Layers of stars. */
  uStars: { value: number };
  /** The seam's light; the near sky's light (the glint, the glass's sheen, the tube astern); the far sky's (the tube ahead). */
  uSeam: { value: THREE.Color };
  uGlint: { value: THREE.Color };
  uTintFar: { value: THREE.Color };
  /** Towards the sun, scene axes. */
  uSun: { value: THREE.Vector3 };
  /** The mouth: how open (0 dark glass … 1), and how flooded with the seam's light (0 … 1). */
  uOpen: { value: number };
  uFlood: { value: number };
  uHoleRing: { value: THREE.Color };
  uHoleHot: { value: THREE.Color };
  uHoleCool: { value: THREE.Color };
  /** Inner and outer radius of the hole's disc, in shadow radii; its normal in the body's frame (`poleOfHole`); how much brighter its approaching side is. */
  uHoleDisc: { value: THREE.Vector2 };
  uHolePole: { value: THREE.Vector3 };
  uHoleBeam: { value: number };
  uGasDeep: { value: THREE.Color };
  uGasMid: { value: THREE.Color };
  uGasBright: { value: THREE.Color };
  uGasPale: { value: THREE.Color };
  uGasNight: { value: THREE.Color };
  uGasBands: { value: number };
  /** The giant's pole, which is its ring's normal, in the body's frame (`poleOfGiant`); the ring's colour, and its inner and outer radius in globe radii. */
  uGasPole: { value: THREE.Vector3 };
  uGasRing: { value: THREE.Color };
  uGasRings: { value: THREE.Vector2 };
  /** The throat: metres the starlight has streamed; how bright the flow is (0 … 1); the bend, metres aside per metre² along; the bend's turn, radians. */
  uFlow: { value: THREE.Vector4 };
  /** The throat: the far end's radius, radians; how much of the world astern shows (0 … 1); the glare (0 … 1); the brightness of it all (0 … 1). */
  uEnds: { value: THREE.Vector4 };
  /** The throat: how much of the far deck shows (0 … 1); its height in the scene; how far the tube's tint has gone from the near sky's to the far one's (0 … 1); half the deck's width, metres. */
  uDeck: { value: THREE.Vector4 };
  uDeckPaint: { value: THREE.Color };
  uDeckLight: { value: THREE.Color };
}

/** A giant without rings: an inner radius beyond the outer, so no pixel lies between them. */
const NO_RING = 1000;

export function makeWormholeUniforms(): WormholeUniforms {
  return {
    zemanisterBend: BEND_UNIFORM,
    // The one vector a sunk world is drawn off its place by, shared by every program that knows a place (contract/space.ts).
    zemanisterSunk: SUNK_UNIFORM,
    uMode: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uRadius: { value: 1 },
    uTurn: { value: new THREE.Matrix3() },
    uFar: { value: 0 },
    uSize: { value: new THREE.Vector2(0.1, 0.1) },
    uStars: { value: 3 },
    uSeam: { value: new THREE.Color() },
    uGlint: { value: new THREE.Color() },
    uTintFar: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uOpen: { value: 1 },
    uFlood: { value: 0 },
    uHoleRing: { value: new THREE.Color() },
    uHoleHot: { value: new THREE.Color() },
    uHoleCool: { value: new THREE.Color() },
    uHoleDisc: { value: new THREE.Vector2(1.2, 6) },
    uHolePole: { value: new THREE.Vector3(0, 1, 0) },
    uHoleBeam: { value: 0 },
    uGasDeep: { value: new THREE.Color() },
    uGasMid: { value: new THREE.Color() },
    uGasBright: { value: new THREE.Color() },
    uGasPale: { value: new THREE.Color() },
    uGasNight: { value: new THREE.Color() },
    uGasBands: { value: 6 },
    uGasPole: { value: new THREE.Vector3(0, 1, 0) },
    uGasRing: { value: new THREE.Color() },
    uGasRings: { value: new THREE.Vector2(NO_RING, NO_RING - 1) },
    uFlow: { value: new THREE.Vector4(0, 0, 0, 0) },
    uEnds: { value: new THREE.Vector4(0, 0, 0, 1) },
    uDeck: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDeckPaint: { value: new THREE.Color() },
    uDeckLight: { value: new THREE.Color() },
  };
}

/** The painter that draws a body: 0 the hole, 1 the giant; -1 for a body neither draws (nothing is then painted well: this wormhole joins a hole and a giant). */
export function painterOf(body: SkyBodyDef): -1 | 0 | 1 {
  return body.family === 'hole' ? 0 : body.family === 'gas' ? 1 : -1;
}

/** How far a body reaches, in its own radii: to the rim of a hole's disc, to the edge of a giant's ring. */
export function reachOf(body: SkyBodyDef): number {
  if (body.family === 'hole') return body.outer;
  if (body.family === 'gas') return body.rings ? body.rings.outer : 1;
  return 1;
}

/** Write a body's colours into the uniforms of its painter. Its pole is stood by `poleOfHole` or `poleOfGiant`. */
export function paintBody(u: WormholeUniforms, body: SkyBodyDef): void {
  if (body.family === 'hole') {
    skyColor(body.ring, u.uHoleRing.value);
    skyColor(body.hot, u.uHoleHot.value);
    skyColor(body.cool, u.uHoleCool.value);
    u.uHoleDisc.value.set(body.inner, body.outer);
    u.uHoleBeam.value = body.beaming;
  } else if (body.family === 'gas') {
    skyColor(body.deep, u.uGasDeep.value);
    skyColor(body.mid, u.uGasMid.value);
    skyColor(body.bright, u.uGasBright.value);
    skyColor(body.pale, u.uGasPale.value);
    skyColor(body.night, u.uGasNight.value);
    u.uGasBands.value = body.bands;
    if (body.rings) {
      skyColor(body.rings.color, u.uGasRing.value);
      u.uGasRings.value.set(body.rings.inner, body.rings.outer);
    } else {
      u.uGasRings.value.set(NO_RING, NO_RING - 1);
    }
  }
}

/** Stand the hole's disc: opened `openDeg` towards the viewer (0 edge-on, 90 face-on). */
export function poleOfHole(u: WormholeUniforms, openDeg: number): void {
  const open = openDeg * DEG;
  u.uHolePole.value.set(0, Math.cos(open), Math.sin(open));
}

/** Stand the giant's pole, which is its ring's normal: tipped `axisDeg` against the picture's up and opened `openDeg` towards the viewer. */
export function poleOfGiant(u: WormholeUniforms, axisDeg: number, openDeg: number): void {
  const axis = axisDeg * DEG;
  const open = openDeg * DEG;
  u.uGasPole.value.set(-Math.sin(axis) * Math.cos(open), Math.cos(axis) * Math.cos(open), Math.sin(open));
}

/** A disc or a ring seen from its own deck is opened this little, degrees: all but edge-on. */
const EDGE_ON = 1.2;
/** A giant with no ring of its own tips its pole this far towards the eye, degrees, so that its bands read as curves (as src/world/sky/bodies/gas.ts has it). */
const TIP = 14;

/**
 * Stand a body: as it is seen from space (`arrive` 0: a hole's disc opened by its `open`, a
 * giant tipped by its `axis` with its ring opened by `rings.open`), or as it is seen from its
 * own deck (1: disc or ring all but edge-on, a line across the horizon, the pole upright), or
 * anywhere between.
 */
export function standBody(u: WormholeUniforms, body: SkyBodyDef, arrive = 0): void {
  if (body.family === 'hole') poleOfHole(u, lerp(body.open, EDGE_ON, arrive));
  else if (body.family === 'gas') poleOfGiant(u, lerp(body.axis ?? 0, 0, arrive), lerp(body.rings ? body.rings.open : TIP, EDGE_ON, arrive));
}

const WHITE = new THREE.Color('#ffffff');

/**
 * What both pictures of one end share: the two worlds' bodies and which painter draws the far
 * one, the seam's light (the far world's own colour, paled, and bright enough to glow), the
 * two skies' lights, the sun and the stars.
 */
export function furnishUniforms(u: WormholeUniforms, near: WorldDef, far: WorldDef, stars: number): void {
  paintBody(u, near.sky.space);
  paintBody(u, far.sky.space);
  standBody(u, near.sky.space);
  standBody(u, far.sky.space);
  u.uFar.value = Math.max(0, painterOf(far.sky.space));
  u.uSeam.value.set(far.words.accent).lerp(WHITE, 0.35).multiplyScalar(1.7);
  skyColor(near.sky.sunGlow, u.uGlint.value);
  skyColor(far.sky.sunGlow, u.uTintFar.value);
  u.uSun.value.copy(SUN_DIRECTION);
  u.uStars.value = stars;
}

const _look = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * The matrix that takes a direction of the scene into the frame of a body seen along (x, y, z):
 * that line of sight becomes -Z, the scene's up stays as near +Y as it can, and right is +X.
 * (For a line of sight that is not straight up or down.)
 */
export function frameTowards(target: THREE.Matrix3, x: number, y: number, z: number): THREE.Matrix3 {
  _look.set(x, y, z).normalize();
  _right.set(0, 1, 0).cross(_look).negate().normalize();
  _up.crossVectors(_right, _look);
  return target.set(_right.x, _right.y, _right.z, _up.x, _up.y, _up.z, -_look.x, -_look.y, -_look.z);
}

/**
 * A material of the program. Every one is made with exactly these options and this source, so
 * three gives them all one program (see the header): opaque, written to the depth buffer, seen
 * from both sides, neither tone-mapped nor fogged.
 */
export function makeWormholeMaterial(uniforms: WormholeUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: PROGRAM,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
}

/**
 * The program linked, as far as the renderer has found out: false only once it has been used
 * and failed (three notes that on a program's first use). Not yet drawn, or healthy: true.
 */
export function wormholeLinked(renderer: THREE.WebGLRenderer): boolean {
  const programs = renderer.info.programs as unknown as readonly { name?: string; diagnostics?: { runnable?: boolean } }[] | null | undefined;
  if (!programs) return true;
  for (let i = 0; i < programs.length; i++) {
    const program = programs[i];
    if (program.name === PROGRAM) return program.diagnostics?.runnable !== false;
  }
  return true;
}

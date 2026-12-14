/**
 * Everything a meteor shower draws (see ./index.ts for what a shower is), as ONE batch: one
 * mesh, one program, one draw call while a shower is on and none otherwise.
 *
 * WHY ONE BATCH. The Moon's busiest view has one draw call to spare for the whole of this
 * batch of features, and a shower takes it. So the streaks in the sky, the rocks on their way
 * down, the ring of light and its column, the flash, the dust, the chips, the ring of dust
 * that runs out across the ground and the glow left in the bowl are all instances of one
 * quad, told apart by a number.
 *
 * HOW. One `THREE.Mesh` named `<world>-meteors` on an instanced quad and one `ShaderMaterial`
 * named `ZemanisterMeteors`: premultiplied blending (a pixel may add light, cover, or both), no
 * depth write, not tone-mapped, no fog. Three instanced attributes of four floats:
 *   aA  where it starts, and its size
 *   aB  its velocity, or the ground's normal, or its travel across the sky; and its kind
 *   aC  when it was born, how long it lives, its brightness (dust: a seed), a weight
 * EVERYTHING MOVES IN THE VERTEX SHADER from the clock (p = p0 + v t - ½ g t²), so a frame
 * costs one uniform; an instance that is not born yet or past its life collapses to nothing.
 * A spawn writes one slot of a ring cursor. The kinds:
 *   1  a rock on its way down: a ribbon turned to the eye about its own line
 *   2  a streak across the sky: at the far plane, lowered with the sky, never bent, hidden by the ground
 *   3  the column of light over a marked spot
 *   4  the ring of light, closing on the size of the crater to come, laid in the plane fitted
 *      to the ground it closes over
 *   5  the flash of a landing
 *   6  dust, as the rover's own puffs are drawn: a sunlit crown, a soft foot
 *   7  a chip
 *   8  the ring of dust that runs out along the ground: when it reaches the rover, the rover is thrown
 *   9  the glow left in the bowl
 *   10 a rock that fell beyond the horizon: a glow low in the sky, drawn as the sky is
 * What stands in the world is lowered whole with the ground under its middle (the bend,
 * render/bend.ts), so a disc stays a disc and a ring a ring.
 *
 * THE RULES IT KEEPS. Nothing is allocated per frame or per spawn. The mesh hangs under its
 * world's group, hidden, from the pack's build: the program is compiled with the world, and
 * both worlds share it. It is visible only while something is alive; at rest `update` is one
 * comparison. Its clock runs in `update` alone, so a pause or photo mode freezes a shower in
 * mid-fall. How MUCH is drawn follows the quality tier, read at each spawn (dust 28 / 20 / 10
 * for a big landing, chips 16 / 11 / 6; the batch holds 160 / 112 / 64 quads); with reduced
 * motion half the dust at 0.6 of the pace, no chips, a flash that comes up and goes at white.
 * `uSkyTurn` (the sky's turn, world/sky/shared.ts) is left unset: unset it is no turn, and
 * neither of these skies turns.
 *
 * DEBUG: through ./index.ts (`debug.look`: quads alive, the capacity, whether it is drawn).
 *
 * Reckoned, not seen: nobody has looked at any of it.
 */
import * as THREE from 'three';
import { WORLDS } from '../../config';
import type { ShowerDef } from '../../contract/meteors';
import { BEND_PARS, BEND_UNIFORM } from '../../render/bend';
import type { GameContext } from '../../types';
import { GLSL_SKY_PROJECT, SKY_SINK } from '../sky/shared';
import { METEORS } from './plan';

/** Quads the batch holds at full detail, and at the least. */
const MOST = 160;
const LEAST = 64;

const KIND = { streak: 1, sky: 2, column: 3, ring: 4, flash: 5, dust: 6, chip: 7, shock: 8, ember: 9, far: 10 } as const;

/** How the things of a shower are drawn: sizes in metres, angles in radians, seconds. */
const LOOK = {
  /** A rock on its way down: half its width, its tail, its brightness. Big, small. */
  rock: { big: { width: 0.55, tail: 14, bright: 1.6 }, small: { width: 0.22, tail: 6, bright: 0.9 } },
  /**
   * A streak across the sky: its life, the arc it crosses, half its width; it starts this high
   * (degrees: from, to) and this far either side of where the camera looks. Low: the resting
   * chase picture ends 13 degrees up (core/camera.ts: pitch 17 less a frame drop of 9, half a
   * lens of 42); the ground hides what goes under the horizon. Reckoned, not seen.
   */
  sky: { life: 0.85, arc: THREE.MathUtils.degToRad(17), width: THREE.MathUtils.degToRad(0.2), up: [5, 26], aside: 0.7, slant: THREE.MathUtils.degToRad(38) },
  /** The column: half its width. */
  column: 0.45,
  /** The flash: its radius big and small, its life and its brightness (over 1 it blooms); with reduced motion it stays at white. */
  flash: { big: 9, small: 3.2, life: 0.25, bright: [2.2, 1.2], calmLife: 0.6, calmBright: [0.9, 0.5] },
  /** Dust: its peak opacity (the rover's own puffs are 0.62); a small landing's puffs are this share of a big one's in size, pace and life. */
  dust: { opacity: 0.6, small: 0.6 },
  /** A chip: its radius and brightness. */
  chip: { size: 0.1, bright: 1.5 },
  /** The ring of dust: this high over the landing, this opaque when it starts. */
  shock: { lift: 0.25, opacity: 0.5 },
  /** The glow in the bowl: this share of the crater's radius, this high over where it lies. */
  ember: { size: 0.9, lift: 0.3, bright: 1.1 },
  /** A rock beyond the horizon: this high in the sky, this wide, for this long. */
  far: { up: THREE.MathUtils.degToRad(3), width: THREE.MathUtils.degToRad(7), life: 0.7, bright: 0.6 },
} as const;

/** A number as GLSL wants a float written. */
const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

const VERTEX = /* glsl */ `
attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
uniform float uTime;
uniform float uGravity;
varying vec2 vAt;
varying vec4 vWhat;
varying vec2 vShape;
${BEND_PARS}
${GLSL_SKY_PROJECT}

// A unit vector across \`line\` and across the line of sight to \`mv\` (both in view space): what turns a ribbon to the eye about its own line.
vec3 meteorAcross( vec3 line, vec3 mv ) {
	vec3 side = cross( line, mv );
	float span = length( side );
	return span > 1e-5 ? side / span : vec3( 1.0, 0.0, 0.0 );
}

void main() {
	float kind = aB.w;
	float since = uTime - aC.x;
	float age = since / max( aC.y, 1e-3 );
	vAt = position.xy * 2.0;
	vWhat = vec4( kind, age, aC.z, aC.w );
	vShape = vec2( 0.0 );
	// A slot that holds nothing, is not born yet or is past its life: no size, and off the picture.
	if ( kind < 0.5 || since < 0.0 || age >= 1.0 ) {
		gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
		return;
	}
	if ( kind < 1.5 ) {
		// 1: a rock on its way down. aA: where it starts, half its width. aB: its velocity. aC.w: its tail, metres.
		vec3 head = aA.xyz + aB.xyz * since;
		vec3 line = normalize( aB.xyz );
		float tail = aC.w * smoothstep( 0.0, 0.2, age );
		vec4 mvHead = viewMatrix * vec4( head, 1.0 );
		vec4 mv = viewMatrix * vec4( head - line * tail * ( 0.5 - position.x ), 1.0 );
		mv.xyz += meteorAcross( mat3( viewMatrix ) * line, mv.xyz ) * position.y * 2.0 * aA.w;
		gl_Position = projectionMatrix * zemanisterBentAt( mv, mvHead );
		return;
	}
	if ( kind < 2.5 ) {
		// 2: a streak across the sky. aA: where it starts (a direction), half its width (radians). aB: the way it goes (a unit tangent). aC.w: the arc it crosses.
		float arc = aC.w * age;
		float back = max( 0.0, arc - aC.w * 0.38 );
		vec3 head = aA.xyz * cos( arc + 0.004 ) + aB.xyz * sin( arc + 0.004 );
		vec3 tail = aA.xyz * cos( back ) + aB.xyz * sin( back );
		vec3 seen = normalize( mix( tail, head, position.x + 0.5 ) );
		vec3 side = normalize( cross( head, tail ) );
		gl_Position = skyProject( seen + side * position.y * 2.0 * aA.w );
		return;
	}
	if ( kind > 9.5 ) {
		// 10: a rock that fell beyond the horizon. aA: where in the sky (a direction), half its width (radians).
		vec3 east = normalize( cross( aA.xyz, vec3( 0.0, 1.0, 0.0 ) ) );
		vec3 north = cross( east, aA.xyz );
		gl_Position = skyProject( aA.xyz + ( east * position.x + north * position.y ) * 2.0 * aA.w );
		return;
	}
	if ( kind < 3.5 ) {
		// 3: the column. aA: its foot, half its width. aC.w: its height.
		vec4 mvFoot = viewMatrix * vec4( aA.xyz, 1.0 );
		vec3 up = viewMatrix[ 1 ].xyz;
		vec4 mv = mvFoot;
		mv.xyz += up * ( position.y + 0.5 ) * aC.w + meteorAcross( up, mvFoot.xyz ) * position.x * 2.0 * aA.w;
		gl_Position = projectionMatrix * zemanisterBentAt( mv, mvFoot );
		return;
	}
	if ( kind < 4.5 || ( kind > 7.5 && kind < 8.5 ) ) {
		// Laid in a plane. aA: its middle. aB: the plane's normal (near enough upright: never along z).
		vec3 facing = normalize( aB.xyz );
		vec3 east = normalize( cross( vec3( 0.0, 0.0, 1.0 ), facing ) );
		vec3 south = cross( facing, east );
		float reach = 1.0;
		if ( kind < 4.5 ) {
			// 4: the ring of light. aA.w: the crater's radius. It closes from ${f(METEORS.ring)} radii on the crater itself.
			reach = aA.w * ${f(METEORS.ring * 1.12)};
			vShape = vec2( aA.w * mix( ${f(METEORS.ring)}, 1.0, age ) / reach, 0.13 * aA.w / reach );
		} else {
			// 8: the ring of dust. aA.w: how fast it runs out, m/s.
			reach = aA.w * aC.y * 1.06;
			vShape = vec2( aA.w * since / reach, 2.2 / reach );
		}
		vec4 mvMiddle = viewMatrix * vec4( aA.xyz, 1.0 );
		vec4 mv = viewMatrix * vec4( aA.xyz + ( east * position.x + south * position.y ) * 2.0 * reach, 1.0 );
		gl_Position = projectionMatrix * zemanisterBentAt( mv, mvMiddle );
		return;
	}
	// 5 the flash, 6 dust, 7 a chip, 9 the glow in the bowl: turned to the eye. aA: where it starts, its radius. aB: its velocity.
	bool dust = kind > 5.5 && kind < 6.5;
	float pull = dust ? ${f(METEORS.dust.gravity)} * uGravity : ( kind > 6.5 && kind < 7.5 ? uGravity : 0.0 );
	vec3 middle = aA.xyz + aB.xyz * since - vec3( 0.0, 0.5 * pull * since * since, 0.0 );
	float size = aA.w;
	// A puff swells as it rises; a flash opens.
	if ( dust ) size *= mix( ${f(METEORS.dust.size[0] / METEORS.dust.size[1])}, 1.0, sqrt( age ) );
	else if ( kind < 5.5 ) size *= mix( 0.35, 1.0, sqrt( age ) );
	vec4 mvMiddle = viewMatrix * vec4( middle, 1.0 );
	vec4 mv = mvMiddle;
	// (The glow lies in a bowl: seen from the chase view it is wider than it is tall.)
	mv.xy += position.xy * 2.0 * size * vec2( 1.0, kind > 8.5 ? 0.5 : 1.0 );
	gl_Position = projectionMatrix * zemanisterBentAt( mv, mvMiddle );
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uDust;
uniform vec3 uStreak;
uniform vec3 uRing;
uniform vec3 uEmber;
uniform float uCalm;
varying vec2 vAt;
varying vec4 vWhat;
varying vec2 vShape;

void main() {
	float kind = vWhat.x;
	// Multisampling can extrapolate a varying past the edge of the quad.
	float age = clamp( vWhat.y, 0.0, 1.0 );
	vec2 at = clamp( vAt, -1.0, 1.0 );
	float r = length( at );
	float bright = vWhat.z;
	vec3 glow = vec3( 0.0 );
	vec3 body = vec3( 0.0 );
	float cover = 0.0;
	if ( kind < 2.5 ) {
		// A streak, on its way down or across the sky: a bright head and a tail that thins to nothing.
		float run = at.x * 0.5 + 0.5;
		float across = 1.0 - abs( at.y );
		float fade = kind < 1.5 ? smoothstep( 0.0, 0.08, age ) : min( 1.0, age * 6.0 ) * ( 1.0 - age * age );
		glow = uStreak * ( run * run * run * 0.7 + smoothstep( 0.9, 1.0, run ) * 0.9 ) * across * across * fade * bright;
	} else if ( kind < 3.5 ) {
		// The column: brightest at its foot and down its middle.
		float across = 1.0 - abs( at.x );
		float height = at.y * 0.5 + 0.5;
		glow = uRing * across * across * ( 1.0 - height ) * 0.45 * smoothstep( 0.0, 0.12, age ) * bright;
	} else if ( kind < 4.5 ) {
		// The ring of light, closing: a thin bright line with a soft skirt inside it, beating quicker as the rock comes.
		float off = ( r - vShape.x ) / vShape.y;
		float edge = 1.0 - smoothstep( 0.5, 1.0, abs( off ) );
		float skirt = off < 0.0 ? ( 1.0 - smoothstep( 0.0, 5.0, - off ) ) * 0.16 : 0.0;
		float beat = 0.78 + 0.22 * sin( age * age * 60.0 );
		glow = uRing * ( edge + skirt ) * beat * smoothstep( 0.0, 0.08, age ) * bright;
	} else if ( kind < 5.5 ) {
		// The flash: brighter than white for a moment; with reduced motion a glow that comes up and goes.
		float rise = uCalm > 0.5 ? sin( age * 3.14159265 ) : ( 1.0 - age ) * ( 1.0 - age );
		float disc = 1.0 - smoothstep( 0.0, 1.0, r );
		glow = mix( uStreak, uEmber, 0.25 ) * disc * disc * rise * bright;
	} else if ( kind < 6.5 ) {
		// Dust, as the rover's own puffs are drawn: a soft rim, a soft foot, a sunlit crown. (Its third number is a seed.)
		float fade = smoothstep( 0.0, 0.08, age ) * ( 1.0 - age );
		cover = vWhat.w * fade * ( 1.0 - smoothstep( 0.45, 1.0, r ) ) * smoothstep( -0.95, -0.2, at.y );
		body = mix( uDust * 0.82, mix( uDust, vec3( 1.0 ), 0.3 ), clamp( at.y * 0.55 + 0.6, 0.0, 1.0 ) ) * ( 0.94 + 0.12 * bright );
	} else if ( kind < 7.5 ) {
		// A chip: a hot point that cools as it flies.
		float spot = 1.0 - smoothstep( 0.2, 1.0, r );
		glow = mix( uStreak, uEmber, age ) * spot * ( 1.0 - age * age ) * bright;
	} else if ( kind < 8.5 ) {
		// The ring of dust running out: a band on the ground, thinner the further it has run. (Its third number is its opacity.)
		float off = abs( r - vShape.x ) / vShape.y;
		cover = bright * ( 1.0 - smoothstep( 0.3, 1.0, off ) ) * ( 1.0 - age ) * ( 1.0 - age );
		body = mix( uDust, vec3( 1.0 ), 0.2 );
	} else if ( kind < 9.5 ) {
		// The glow in the bowl, dying away.
		float disc = 1.0 - smoothstep( 0.1, 1.0, r );
		glow = uEmber * disc * disc * ( 1.0 - age ) * ( 1.0 - age ) * ( 0.85 + 0.15 * sin( age * 90.0 ) ) * bright;
	} else {
		// Beyond the horizon: a glow that comes up and goes.
		float disc = 1.0 - smoothstep( 0.0, 1.0, r );
		glow = mix( uStreak, uEmber, 0.4 ) * disc * disc * sin( age * 3.14159265 ) * bright;
	}
	if ( cover < 0.003 && glow.r + glow.g + glow.b < 0.003 ) discard;
	// Premultiplied: what covers, covers; what glows, adds.
	gl_FragColor = vec4( body * cover + glow, cover );
	#include <colorspace_fragment>
}
`;

export interface MeteorLook {
  /** Quads alive, the batch's capacity at this tier, whether it is drawn. */
  readonly alive: number;
  readonly capacity: number;
  readonly drawn: boolean;
  /** A rock on its way down: from (x, y, z) at (vx, vy, vz) for `seconds`. */
  streak(x: number, y: number, z: number, vx: number, vy: number, vz: number, seconds: number, big: boolean): void;
  /** A streak across the sky, in the part of it `camera` faces, going the shower's way (`heading`: the bearing the rocks travel towards). */
  sky(camera: THREE.Camera, heading: number): void;
  /** The ring of light at (x, y, z), laid across the normal (nx, ny, nz), closing on `radius` over `seconds`, and its column. */
  mark(x: number, y: number, z: number, nx: number, ny: number, nz: number, radius: number, seconds: number): void;
  /** A landing at (x, y, z): the flash, the dust and the chips; a big one's ring of dust, and the glow in a bowl of `radius` whose floor is `floor`. */
  burst(x: number, y: number, z: number, big: boolean, radius: number, floor: number): void;
  /** A rock that fell beyond the horizon, the way the shower goes. */
  far(heading: number): void;
  /** Once a frame: the clock, the upload, whether the batch is drawn. */
  update(dt: number): void;
  /** Everything away at once. */
  clear(): void;
  dispose(): void;
}

export function createMeteorLook(ctx: GameContext, def: Readonly<ShowerDef>): MeteorLook {
  const calm = ctx.reducedMotion;
  const gravity = Math.abs(WORLDS[def.world].gravity);

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const a = new Float32Array(MOST * 4);
  const b = new Float32Array(MOST * 4);
  const c = new Float32Array(MOST * 4);
  const attributes = [new THREE.InstancedBufferAttribute(a, 4), new THREE.InstancedBufferAttribute(b, 4), new THREE.InstancedBufferAttribute(c, 4)];
  for (const attribute of attributes) attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aA', attributes[0]);
  geometry.setAttribute('aB', attributes[1]);
  geometry.setAttribute('aC', attributes[2]);

  const uniforms = {
    uTime: { value: 0 },
    uGravity: { value: gravity },
    uDust: { value: new THREE.Color(WORLDS[def.world].dust) },
    uStreak: { value: new THREE.Color(def.colors.streak) },
    uRing: { value: new THREE.Color(def.colors.ring) },
    uEmber: { value: new THREE.Color(def.colors.ember) },
    uCalm: { value: calm ? 1 : 0 },
    uSkySink: SKY_SINK,
    zemanisterBend: BEND_UNIFORM,
  };
  const material = new THREE.ShaderMaterial({
    name: 'ZemanisterMeteors',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    // Premultiplied: a pixel may add light (alpha 0), cover (alpha), or both.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    side: THREE.DoubleSide,
    // The ring and the band lie a hand above the ground: this keeps them from fighting it far off.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${def.world}-meteors`;
  // Its instances are all round the rover and in the sky: there is no sphere worth testing.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  ctx.scene.add(mesh);

  /** The batch's own clock, and the latest moment anything in it is alive. */
  let clock = 0;
  let latest = 0;
  /** When each slot's instance ends. */
  const ends = new Float32Array(MOST);
  let capacity = MOST;
  let cursor = 0;
  /** Slots written since the last upload: from, to (inclusive); -1 for none. */
  let dirtyFrom = -1;
  let dirtyTo = -1;

  /** The tier may have changed since the last spawn: how many quads the batch holds now. */
  const applyDetail = (detail: number): void => {
    const next = Math.min(MOST, Math.max(LEAST, Math.round(MOST * detail)));
    if (next === capacity) return;
    capacity = next;
    geometry.instanceCount = capacity;
    if (cursor >= capacity) cursor = 0;
  };
  geometry.instanceCount = capacity;

  /** Write one instance into the next slot of the ring. `delay`: seconds from now until it is born. */
  const put = (kind: number, x: number, y: number, z: number, size: number, bx: number, by: number, bz: number, life: number, bright: number, weight: number, delay = 0): void => {
    const slot = cursor;
    cursor = (cursor + 1) % capacity;
    const o = slot * 4;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
    a[o + 3] = size;
    b[o] = bx;
    b[o + 1] = by;
    b[o + 2] = bz;
    b[o + 3] = kind;
    c[o] = clock + delay;
    c[o + 1] = life;
    c[o + 2] = bright;
    c[o + 3] = weight;
    ends[slot] = clock + delay + life;
    if (ends[slot] > latest) latest = ends[slot];
    if (dirtyFrom < 0 || slot < dirtyFrom) dirtyFrom = slot;
    if (slot > dirtyTo) dirtyTo = slot;
  };

  const upload = (): void => {
    if (dirtyFrom < 0) return;
    for (const attribute of attributes) {
      // Ranges are only added: three sends and clears them when the mesh is next drawn, so what clear() queued while hiding the mesh still goes with the next spawn.
      attribute.addUpdateRange(dirtyFrom * 4, (dirtyTo - dirtyFrom + 1) * 4);
      attribute.needsUpdate = true;
    }
    dirtyFrom = dirtyTo = -1;
  };

  const between = (range: readonly [number, number]): number => range[0] + Math.random() * (range[1] - range[0]);
  const gaze = new THREE.Vector3();
  const start = new THREE.Vector3();
  const travel = new THREE.Vector3();

  return {
    get alive() {
      let count = 0;
      for (let i = 0; i < capacity; i++) if (ends[i] > clock) count++;
      return count;
    },
    get capacity() {
      return capacity;
    },
    get drawn() {
      return mesh.visible;
    },

    streak(x, y, z, vx, vy, vz, seconds, big) {
      applyDetail(ctx.quality.settings.detail);
      const rock = big ? LOOK.rock.big : LOOK.rock.small;
      put(KIND.streak, x, y, z, rock.width, vx, vy, vz, seconds, rock.bright, rock.tail);
    },

    sky(camera, heading) {
      applyDetail(ctx.quality.settings.detail);
      // It starts in the part of the sky the camera faces, low enough to cross the resting picture (LOOK.sky.up).
      camera.getWorldDirection(gaze);
      const bearing = Math.atan2(gaze.x, gaze.z) + (Math.random() - 0.5) * 2 * LOOK.sky.aside;
      const up = THREE.MathUtils.degToRad(between(LOOK.sky.up));
      start.set(Math.sin(bearing) * Math.cos(up), Math.sin(up), Math.cos(bearing) * Math.cos(up));
      // Every streak of a shower goes the shower's way, slanting down: that way, taken along the sky where it starts.
      travel.set(Math.sin(heading) * Math.cos(LOOK.sky.slant), -Math.sin(LOOK.sky.slant), Math.cos(heading) * Math.cos(LOOK.sky.slant));
      travel.addScaledVector(start, -travel.dot(start));
      // Coming straight at the eye it has no way along the sky: none is drawn.
      if (travel.lengthSq() < 0.01) return;
      travel.normalize();
      // Half as fast with reduced motion.
      put(KIND.sky, start.x, start.y, start.z, LOOK.sky.width, travel.x, travel.y, travel.z, calm ? LOOK.sky.life * 2 : LOOK.sky.life, 1, LOOK.sky.arc);
    },

    mark(x, y, z, nx, ny, nz, radius, seconds) {
      applyDetail(ctx.quality.settings.detail);
      put(KIND.ring, x, y, z, radius, nx, ny, nz, seconds, 1, 0);
      put(KIND.column, x, y, z, LOOK.column, 0, 1, 0, seconds, 1, METEORS.column);
    },

    burst(x, y, z, big, radius, floor) {
      const detail = ctx.quality.settings.detail;
      applyDetail(detail);
      const flash = big ? LOOK.flash.big : LOOK.flash.small;
      put(KIND.flash, x, y + 0.6, z, flash, 0, 0, 0, calm ? LOOK.flash.calmLife : LOOK.flash.life, (calm ? LOOK.flash.calmBright : LOOK.flash.bright)[big ? 0 : 1], 0);

      // A fan of dust: up and out, slower with reduced motion and half as many.
      const scale = big ? 1 : LOOK.dust.small;
      const pace = (calm ? 0.6 : 1) * scale;
      const puffs = Math.round((big ? METEORS.dust.big : METEORS.dust.small) * detail * (calm ? 0.5 : 1));
      for (let i = 0; i < puffs; i++) {
        const turn = Math.random() * Math.PI * 2;
        const speed = between(METEORS.dust.speed) * pace;
        const lean = 0.25 + Math.random() * 0.55;
        const out = big ? Math.random() * radius * 0.6 : Math.random() * 0.6;
        put(
          KIND.dust,
          x + Math.cos(turn) * out,
          y + 0.2,
          z + Math.sin(turn) * out,
          METEORS.dust.size[1] * scale * (0.7 + Math.random() * 0.3),
          Math.cos(turn) * speed * lean,
          speed * Math.sqrt(1 - lean * lean),
          Math.sin(turn) * speed * lean,
          between(METEORS.dust.life) * scale,
          Math.random(),
          LOOK.dust.opacity * (0.7 + Math.random() * 0.3),
          Math.random() * 0.12,
        );
      }

      // Chips: quick, hot, and down again under the world's own gravity. None with reduced motion.
      const chips = calm ? 0 : Math.round((big ? METEORS.chips.big : METEORS.chips.small) * detail);
      for (let i = 0; i < chips; i++) {
        const turn = Math.random() * Math.PI * 2;
        const speed = between(METEORS.chips.speed) * scale;
        const lean = 0.2 + Math.random() * 0.6;
        const rise = speed * Math.sqrt(1 - lean * lean);
        // Alive until it is back down where it started.
        put(KIND.chip, x, y + 0.3, z, LOOK.chip.size, Math.cos(turn) * speed * lean, rise, Math.sin(turn) * speed * lean, (2 * rise) / gravity, LOOK.chip.bright, 0);
      }

      if (!big) return;
      // The ring of dust: it is what says when the blow arrives.
      put(KIND.shock, x, y + LOOK.shock.lift, z, METEORS.shock, 0, 1, 0, METEORS.shockReach / METEORS.shock, LOOK.shock.opacity, 0);
      put(KIND.ember, x, floor + LOOK.ember.lift, z, radius * LOOK.ember.size, 0, 0, 0, METEORS.ember, LOOK.ember.bright, 0);
    },

    far(heading) {
      applyDetail(ctx.quality.settings.detail);
      put(KIND.far, Math.sin(heading) * Math.cos(LOOK.far.up), Math.sin(LOOK.far.up), Math.cos(heading) * Math.cos(LOOK.far.up), LOOK.far.width, 0, 0, 0, LOOK.far.life, LOOK.far.bright, 0);
    },

    update(dt) {
      // At rest: one comparison.
      if (latest <= clock) {
        if (mesh.visible) mesh.visible = false;
        return;
      }
      clock += dt;
      uniforms.uTime.value = clock;
      upload();
      mesh.visible = clock < latest;
    },

    clear() {
      for (let i = 0; i < MOST; i++) {
        b[i * 4 + 3] = 0;
        ends[i] = 0;
      }
      latest = 0;
      dirtyFrom = 0;
      dirtyTo = MOST - 1;
      upload();
      mesh.visible = false;
    },

    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

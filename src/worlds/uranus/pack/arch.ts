/**
 * The rings, seen from the ground: Uranus lies on its side, so its rings stand straight up
 * out of the horizon and go over the sky as one thin arch.
 *
 * Far geometry of the world's own, not a sky body: nine narrow bands in an upright plane that
 * passes 600 m east-north-east of the world's centre, round a point far below the ground.
 * From the Tiltyard the near leg climbs out of the north, a little right of the rocket,
 * leans over the eastern sky and comes down again in the south-east; driving across the ice
 * moves it a little, as something that large and that far would.
 *
 * One mesh, one draw call, one small program of its own (compiled with the world: it is
 * installed by the pack, never by a site). It is drawn like the sky's own things: after the
 * world, pinned just inside the far plane, so the ground and everything on it stand in front
 * of it and the camera's far plane never cuts it; before the clouds, so they pass in front.
 * It fades into the haze at the horizon and is held under the bloom's threshold.
 *
 * ROUND THE WORLD. A rover driven out over the horizon is carried to the far side of the ice
 * (src/contract/edge.ts), and the picture must be the same before and after. A thing that
 * shifts as the rover drives would stand somewhere else in the sky there, so out on the
 * rover's own dome the arch is a thing of the sky and nothing more: it is drawn as it is seen
 * from the middle of the world, at the camera's height, whichever side the rover is on, and it
 * comes down with the sky that is lowered to meet the bent ground (`SKY_SINK`). Between the
 * plain and the dome the eye it is seen from glides from the camera to the middle with the
 * bend's weight, so over those few metres the arch swings to where the middle sees it (its top,
 * a kilometre off, by up to 9 degrees when the way out runs along the rings) and nothing
 * jumps. On the plain it is drawn exactly as it always was.
 *
 * UNDER A SHIP that climbs or lands, the world is drawn `zemanisterSunk` off its own place
 * (contract/space.ts; zero at every other time) and the arch goes down with it, being that
 * world's own geometry. Seen from the camera it needs nothing for that (the eye's ray to a
 * vertex has both ends as drawn). Only the eye that glides to the middle of the world measures
 * against a place of that world (`uMiddle`): there the camera and the vertex are both taken as
 * they stand to the world's own place, less that vector. With the vector zero the program is
 * what it was, bit for bit.
 */
import * as THREE from 'three';
import { SUNK_UNIFORM } from '../../../contract/space';
import type { GameContext, System } from '../../../types';
import { GLSL_CEILING, GLSL_DITHER, SKY_FADE_BLENDING, SKY_ORDER, SKY_SINK, SKY_SINK_FULL } from '../../../world/sky/shared';
import { SKY } from '../sky';
import { CX, CZ } from './tones';

/** Where the plane of the rings stands: the bearing of its nearest point from the world's centre (degrees), and how far that is. */
const NORMAL_BEARING = 80;
const OFFSET = 600;
/** The rings' centre lies this far under the ground. */
const DEPTH = 320;
/**
 * The bands: inner and outer radius in metres, and how bright each is. Narrow, with wide gaps,
 * and one broad bright one outermost but one: thin rings, not Saturn's sheet.
 */
const BANDS: readonly (readonly [number, number, number])[] = [
  [1180, 1187, 0.34],
  [1206, 1212, 0.3],
  [1232, 1245, 0.52],
  [1270, 1277, 0.34],
  [1300, 1319, 0.66],
  [1352, 1360, 0.42],
  [1384, 1395, 0.5],
  [1432, 1488, 0.96],
  [1530, 1538, 0.36],
];
const SEGMENTS = 72;

const VERTEX = /* glsl */ `
attribute vec2 aBand;
uniform float uSkySink;
uniform vec2 uMiddle;
uniform vec3 zemanisterSunk;
varying vec2 vBand;
varying float vRise;
void main() {
	vec4 world = modelMatrix * vec4( position, 1.0 );
	vBand = aBand;
	vec4 clip;
	if ( uSkySink > 0.0 ) {
		// Out over the edge (see the header): seen from between the camera and the middle of the
		// world, by how far the sky has come down, and lowered with it as the sky's own things are.
		// (The middle is a place of this world: the camera and the vertex as they stand to it.)
		float held = min( uSkySink / ${SKY_SINK_FULL}, 1.0 );
		vec2 level = mix( cameraPosition.xz - zemanisterSunk.xz, uMiddle, held );
		vec3 away = world.xyz - zemanisterSunk - vec3( level.x, cameraPosition.y - zemanisterSunk.y, level.y );
		float range = length( away );
		// It thins into the haze of the sky's own horizon, which goes down with it.
		vRise = away.y / range;
		away.y -= uSkySink * range;
		clip = projectionMatrix * vec4( mat3( viewMatrix ) * away, 1.0 );
	} else {
		vec3 away = world.xyz - cameraPosition;
		vRise = away.y / length( away );
		clip = projectionMatrix * viewMatrix * world;
	}
	// With the sky: a hair inside the far plane, in front of the dome and behind the world.
	clip.z = clip.w * 0.99999;
	gl_Position = clip;
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uHaze;
varying vec2 vBand;
varying float vRise;
${GLSL_DITHER}
${GLSL_CEILING}
void main() {
	// Soft across each band, and thinning into the haze towards the horizon.
	float across = 1.0 - vBand.x * vBand.x * vBand.x * vBand.x;
	float clear = smoothstep( 0.0, 0.11, vRise );
	float alpha = vBand.y * across * ( 0.42 + 0.58 * clear ) * smoothstep( -0.004, 0.015, vRise );
	if ( alpha <= 0.002 ) discard;
	vec3 color = mix( uHaze, uColor, 0.6 + 0.4 * clear );
	gl_FragColor = vec4( skyCeiling( color ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	gl_FragColor *= alpha;
}
`;

export function createRingArch(ctx: GameContext): System {
  const positions: number[] = [];
  const bands: number[] = [];
  const indices: number[] = [];
  const bearing = (NORMAL_BEARING * Math.PI) / 180;
  // The plane's nearest point, and the level direction that lies in it.
  const nx = Math.sin(bearing);
  const nz = -Math.cos(bearing);
  const x0 = CX + nx * OFFSET;
  const z0 = CZ + nz * OFFSET;
  const tx = -nz;
  const tz = nx;
  for (const [inner, outer, bright] of BANDS) {
    // Only the part that stands above the ground, and a little under it for the rim to hide.
    const reach = Math.acos((DEPTH - 30) / outer);
    const base = positions.length / 3;
    for (let i = 0; i <= SEGMENTS; i++) {
      const angle = -reach + (i / SEGMENTS) * reach * 2;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      positions.push(x0 + tx * sin * inner, -DEPTH + cos * inner, z0 + tz * sin * inner, x0 + tx * sin * outer, -DEPTH + cos * outer, z0 + tz * sin * outer);
      bands.push(-1, bright, 1, bright);
      if (i < SEGMENTS) {
        const a = base + i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aBand', new THREE.Float32BufferAttribute(bands, 2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    name: 'UranusRingArch',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color('#f2fffb') },
      uHaze: { value: new THREE.Color(typeof SKY.horizon === 'string' ? SKY.horizon : '#bfe0d8') },
      // How far the sky has come down (the sky writes it, once a frame), and the middle of the world.
      uSkySink: SKY_SINK,
      uMiddle: { value: new THREE.Vector2(CX, CZ) },
      // Where a ship's climb or landing has the world drawn off its own place: the one vector, shared.
      zemanisterSunk: SUNK_UNIFORM,
    },
    side: THREE.DoubleSide,
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'uranus-ring-arch';
  mesh.frustumCulled = false;
  mesh.renderOrder = SKY_ORDER.clouds - 1;
  // Not the far-cull's to hide: it is as far as anything gets.
  mesh.userData.selfCulled = true;
  ctx.scene.add(mesh);

  return {
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Home: a banded teal-and-blue giant with pale storm streaks and a thin glowing rim of
 * atmosphere, lit by the same sun as the outpost so it shows a terminator. One small
 * faceted moon swings around it.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import {
  GLSL_DITHER,
  GLSL_NOISE,
  GLSL_SKY_PROJECT,
  PLANET_ANGULAR_RADIUS,
  PLANET_DIRECTION,
  SKY_ORDER,
  SUN_DIRECTION,
  linear,
} from './shared';

/** Arbitrary: sky objects have no parallax, only their angular size matters. */
const DISTANCE = 100;
const RADIUS = DISTANCE * Math.tan(THREE.MathUtils.degToRad(PLANET_ANGULAR_RADIUS));
/** Radians per second: one turn in about twenty minutes. */
const SPIN_RATE = 0.0052;
const ATMOSPHERE_SCALE = 1.075;

const MOON_RADIUS = RADIUS * 0.062;
const MOON_ORBIT = RADIUS * 1.62;
const MOON_PERIOD = 420;
/** Where on its orbit the moon starts (and stays, with reduced motion): off the planet's night side, in front of it. */
const MOON_PHASE = 0.62;

/** Shared by everything round that hangs in the sky: a mesh placed around the camera, drawn at infinity. */
export const BODY_VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vNormalWorld;
varying vec3 vRelative;
${GLSL_SKY_PROJECT}
void main() {
	vLocal = position;
	vNormalWorld = mat3( modelMatrix ) * normal;
	vRelative = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
	gl_Position = skyProject( vRelative );
}
`;

const PLANET_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform float uSpin;
uniform vec3 uDeep;
uniform vec3 uBlue;
uniform vec3 uTeal;
uniform vec3 uPale;
uniform vec3 uNight;
uniform vec3 uRim;
uniform vec3 uHorizon;
uniform float uPresence;
varying vec3 vLocal;
varying vec3 vNormalWorld;
varying vec3 vRelative;
${GLSL_NOISE}
${GLSL_DITHER}

vec3 spin( vec3 p, float angle ) {
	float c = cos( angle );
	float s = sin( angle );
	return vec3( c * p.x + s * p.z, p.y, c * p.z - s * p.x );
}

void main() {
	vec3 p = spin( normalize( vLocal ), uSpin );
	float latitude = p.y;

	// Bands follow latitude, pushed around by slow turbulence stretched along the flow.
	float flow = skyFbm( vec3( p.x * 1.6, p.y * 4.5, p.z * 1.6 ) + 4.0 );
	float ripple = skyNoise( vec3( p.x * 5.0, p.y * 15.0, p.z * 5.0 ) - 2.0 );
	float coordinate = latitude * 5.2 + ( flow - 0.5 ) * 1.5 + ( ripple - 0.5 ) * 0.32;
	float band = 0.5 + 0.5 * sin( coordinate * 3.14159 + 1.2 * sin( coordinate * 1.13 ) );

	// Posterise into a few flat tones with soft joins: chunky, like the rest of the world.
	float steps = band * 4.0;
	float tone = ( floor( steps ) + smoothstep( 0.3, 0.7, fract( steps ) ) ) / 4.0;
	vec3 color = mix( uDeep, uBlue, smoothstep( 0.0, 0.5, tone ) );
	color = mix( color, uTeal, smoothstep( 0.45, 1.0, tone ) );

	// Pale storm streaks dragged out along the bands.
	vec3 q = vec3( p.x * 2.6, p.y * 17.0, p.z * 2.6 );
	q += ( flow - 0.5 ) * vec3( 1.4, 0.0, 1.4 );
	float streaks = smoothstep( 0.56, 0.74, skyFbm( q + 9.0 ) );
	color = mix( color, uPale, streaks * 0.7 );

	// One long-lived oval storm with a dark collar.
	vec3 eye = p - normalize( vec3( 0.52, - 0.36, 0.78 ) );
	float oval = length( vec3( eye.x, eye.y * 2.3, eye.z ) );
	color = mix( color, uDeep, ( 1.0 - smoothstep( 0.17, 0.25, oval ) ) * 0.55 );
	color = mix( color, uPale, ( 1.0 - smoothstep( 0.09, 0.16, oval ) ) * 0.9 );

	// Dusky poles.
	color = mix( color, uDeep, smoothstep( 0.72, 0.98, abs( latitude ) ) * 0.8 );

	vec3 normal = normalize( vNormalWorld );
	vec3 view = - normalize( vRelative );
	float sun = dot( normal, uSunDirection );
	float day = smoothstep( - 0.06, 0.2, sun );
	float facing = clamp( dot( normal, view ), 0.0, 1.0 );

	vec3 lit = color * ( 0.5 + 0.5 * clamp( sun, 0.0, 1.0 ) );
	vec3 shaded = mix( uNight + color * 0.035, lit, day );

	// Atmosphere seen edge-on: a thin bright rim, strongest on the sunlit limb.
	float rim = pow( 1.0 - facing, 2.6 );
	shaded += uRim * rim * ( 0.1 + 0.9 * smoothstep( - 0.25, 0.4, sun ) );

	// The lower limb sinks into the horizon haze.
	float haze = ( 1.0 - smoothstep( 0.0, 0.2, - view.y ) ) * 0.5;
	shaded = mix( shaded, uHorizon, haze );

	gl_FragColor = vec4( max( shaded, 0.0 ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb = skyDither( gl_FragColor.rgb );
	// Blended over the sky as "colour times presence": fully there, that is a plain overwrite.
	gl_FragColor *= uPresence;
}
`;

const HALO_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uRim;
uniform float uInner;
uniform float uPresence;
varying vec3 vNormalWorld;
varying vec3 vRelative;

void main() {
	vec3 normal = normalize( vNormalWorld );
	vec3 view = - normalize( vRelative );
	// Back faces of the shell: 0 at its silhouette, uInner where the planet's own limb sits.
	float depth = clamp( - dot( normal, view ) / uInner, 0.0, 1.0 );
	float glow = depth * depth * depth;
	float sun = smoothstep( - 0.45, 0.5, dot( normal, uSunDirection ) );
	float horizon = smoothstep( - 0.02, 0.16, - view.y );
	gl_FragColor = vec4( uRim * glow * ( 0.06 + 0.94 * sun ) * horizon, 1.0 );
	#include <colorspace_fragment>
	gl_FragColor.rgb *= uPresence;
}
`;

const MOON_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uColor;
uniform vec3 uNight;
uniform float uPresence;
varying vec3 vRelative;

void main() {
	// Face normal from screen-space derivatives: flat facets without duplicating vertices.
	vec3 facet = cross( dFdx( vRelative ), dFdy( vRelative ) );
	float area = length( facet );
	// Degenerate derivatives (a sample on a sliver) would normalise to NaN.
	vec3 normal = area > 0.0 ? facet / area : - normalize( vRelative );
	float sun = clamp( dot( normal, uSunDirection ), 0.0, 1.0 );
	gl_FragColor = vec4( mix( uNight, uColor, 0.06 + 0.94 * sun ), 1.0 );
	#include <colorspace_fragment>
	gl_FragColor *= uPresence;
}
`;

/**
 * Blending for an opaque sky object that can fade: the shader writes colour times presence
 * (and presence as alpha), and the sky behind keeps the rest. Fully present, the result is
 * exactly the object's own colour, as if it were not blended at all.
 */
export const SKY_FADE_BLENDING = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

export interface HomePlanet {
  readonly group: THREE.Group;
  setTime(seconds: number): void;
  /** How much of it shows, 0 … 1, and the horizon colour its lower limb sinks into. */
  setLook(presence: number, horizon: THREE.Color): void;
  dispose(): void;
}

export function createPlanet(): HomePlanet {
  const group = new THREE.Group();
  group.name = 'sky-planet';

  const teal = linear(PALETTE.accent2);
  // Halfway between the palette's violet and teal sits a clear ocean blue.
  const blue = linear(PALETTE.accent4).lerp(teal, 0.5);
  const night = linear(PALETTE.skyTop).lerp(linear(PALETTE.skyMid), 0.7);
  const rim = linear(PALETTE.glass).lerp(teal, 0.35);

  const sphere = new THREE.SphereGeometry(1, 72, 40);
  const planetMaterial = new THREE.ShaderMaterial({
    name: 'OutpostPlanet',
    vertexShader: BODY_VERTEX,
    fragmentShader: PLANET_FRAGMENT,
    uniforms: {
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uSpin: { value: 0 },
      uDeep: { value: linear(PALETTE.skyMid).lerp(blue, 0.3) },
      uBlue: { value: blue.clone().multiplyScalar(0.62) },
      uTeal: { value: teal.clone().multiplyScalar(0.8) },
      uPale: { value: linear(PALETTE.glass).lerp(linear(PALETTE.hull), 0.35) },
      uNight: { value: night },
      uRim: { value: rim.clone().multiplyScalar(0.85) },
      uHorizon: { value: linear(PALETTE.skyHorizon) },
      uPresence: { value: 1 },
    },
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const planet = new THREE.Mesh(sphere, planetMaterial);
  planet.position.copy(PLANET_DIRECTION).multiplyScalar(DISTANCE);
  planet.scale.setScalar(RADIUS);
  // Tip the north pole towards the viewer and over to one side so the bands read as curves, not rulers.
  const facing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), PLANET_DIRECTION.clone().negate());
  planet.quaternion.copy(facing).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.36, 0, -0.3, 'ZXY')));
  planet.renderOrder = SKY_ORDER.planet;

  const haloMaterial = new THREE.ShaderMaterial({
    name: 'OutpostPlanetHalo',
    vertexShader: BODY_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    uniforms: {
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uRim: { value: rim.clone().multiplyScalar(0.7) },
      // -dot(normal, view) of the shell at the angular radius of the planet's limb.
      uInner: { value: Math.sqrt(1 - 1 / (ATMOSPHERE_SCALE * ATMOSPHERE_SCALE)) },
      uPresence: { value: 1 },
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const halo = new THREE.Mesh(sphere, haloMaterial);
  halo.position.copy(planet.position);
  halo.scale.setScalar(RADIUS * ATMOSPHERE_SCALE);
  halo.renderOrder = SKY_ORDER.halo;

  const moonGeometry = new THREE.IcosahedronGeometry(1, 1);
  const moonMaterial = new THREE.ShaderMaterial({
    name: 'OutpostMoonlet',
    vertexShader: BODY_VERTEX,
    fragmentShader: MOON_FRAGMENT,
    uniforms: {
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uColor: { value: linear(PALETTE.groundLight) },
      uNight: { value: night.clone() },
      uPresence: { value: 1 },
    },
    ...SKY_FADE_BLENDING,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const moon = new THREE.Mesh(moonGeometry, moonMaterial);
  moon.scale.setScalar(MOON_RADIUS);
  moon.rotation.set(0.4, 1.1, 0.2);

  for (const mesh of [halo, planet, moon]) {
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // Orbit plane: nearly edge-on to the viewer and tilted, so the moon crosses in front and passes behind.
  const orbitRight = new THREE.Vector3(1, 0, 0).applyQuaternion(facing);
  const orbitUp = new THREE.Vector3(0, 1, 0).applyQuaternion(facing);
  const orbitDepth = PLANET_DIRECTION.clone();
  const orbitAcross = orbitRight.clone().multiplyScalar(Math.cos(0.3)).addScaledVector(orbitUp, Math.sin(0.3));
  const orbitAlong = orbitDepth.clone().multiplyScalar(Math.cos(0.26)).addScaledVector(orbitUp, -Math.sin(0.26));

  const setTime = (seconds: number): void => {
    planetMaterial.uniforms.uSpin.value = seconds * SPIN_RATE;

    const angle = (MOON_PHASE + seconds / MOON_PERIOD) * Math.PI * 2;
    const across = Math.cos(angle) * MOON_ORBIT;
    const along = Math.sin(angle) * MOON_ORBIT;
    moon.position.copy(planet.position).addScaledVector(orbitAcross, across).addScaledVector(orbitAlong, along);
    // No depth buffer up here, so the draw order decides whether the planet hides the moon.
    moon.renderOrder = along > 0 ? SKY_ORDER.moonBehind : SKY_ORDER.moonFront;
  };
  setTime(0);

  // A visit that starts on Mars still draws the planet once, showing nothing, so that its
  // programs are ready before the first sight of it. The moon is the last of the three drawn.
  let warm = false;
  let shown = true;
  moon.onAfterRender = () => {
    if (warm) return;
    warm = true;
    group.visible = shown;
  };

  return {
    group,
    setTime,
    setLook(presence, horizon) {
      planetMaterial.uniforms.uPresence.value = presence;
      haloMaterial.uniforms.uPresence.value = presence;
      moonMaterial.uniforms.uPresence.value = presence;
      (planetMaterial.uniforms.uHorizon.value as THREE.Color).copy(horizon);
      shown = presence > 0.002;
      group.visible = shown || !warm;
    },
    dispose() {
      sphere.dispose();
      moonGeometry.dispose();
      planetMaterial.dispose();
      haloMaterial.dispose();
      moonMaterial.dispose();
    },
  };
}

/**
 * Light through the air above each world. The sun holds the same elevation through
 * a day, so integrate two density profiles once as a function of view elevation.
 * The shader supplies the angular scattering at the actual angle to the sun.
 * Each profile occupies two rows, one for molecules and one for suspended particles.
 * The colours and optical depths are artistic choices for these miniature worlds.
 */
import * as THREE from 'three';
import { WORLD_IDS, WORLDS } from '../../config';
import type { AtmosphereDef } from '../../contract/sky';
import type { SkyLookId } from '../../types';
import { SUN_DIRECTION } from './shared';

const WIDTH = 128;
const STEPS = 32;
const ROWS = 2 * WORLD_IDS.length;
// Distances in molecular scale heights. Dust and droplets stay closer to the surface.
const RADIUS = 790;
const TOP = 9;
const AEROSOL_HEIGHT = 0.23;

/** Integrated scattering along a ray from the surface to the top of a spherical shell. */
function bakeAir(profile: AtmosphereDef, pixels: Uint16Array, row: number): void {
  const toHalf = THREE.DataUtils.toHalfFloat;
  const { molecular, aerosol, forward } = profile;
  for (let i = 0; i < WIDTH; i++) {
    // Spend more of the table close to the horizon, where the column grows fastest.
    const up = (i / (WIDTH - 1)) ** 2;
    const along = RADIUS * up;
    const far = Math.sqrt(along * along + TOP * (2 * RADIUS + TOP)) - along;
    const r = (row * WIDTH + i) * 4;
    const m = r + WIDTH * 4;
    for (let c = 0; c < 3; c++) {
      let rayleigh = 0;
      let mie = 0;
      let depth = 0;
      // Quadratic spacing resolves the dense lower atmosphere along shallow rays.
      for (let step = 0; step < STEPS; step++) {
        const ds = far * (2 * step + 1) / (STEPS * STEPS);
        const s = far * (step / STEPS) ** 2 + ds * 0.5;
        const h = Math.sqrt(RADIUS * RADIUS + s * (s + 2 * along)) - RADIUS;
        const gas = molecular[c] * Math.exp(-h);
        const dust = aerosol[c] * Math.exp(-h / AEROSOL_HEIGHT) / AEROSOL_HEIGHT;
        // The sun is well above the horizon. A plane-parallel column suffices
        // for the second leg, from each sample out towards the light.
        const toSun = (gas + dust * AEROSOL_HEIGHT) / SUN_DIRECTION.y;
        const segment = (gas + dust) * ds;
        const incident = ds * Math.exp(-depth - segment * 0.5 - toSun);
        rayleigh += incident * gas;
        mie += incident * dust;
        depth += segment;
      }
      pixels[r + c] = toHalf(rayleigh);
      pixels[m + c] = toHalf(mie);
    }
    pixels[r + 3] = toHalf(forward);
    pixels[m + 3] = toHalf(profile.sunlight);
  }
}

export const GLSL_AIR = /* glsl */ `
uniform sampler2D uAirTable;
uniform vec4 uAirRows;
uniform float uClearAir;

vec3 airLight( float row, float x, float mu ) {
	vec4 gas = texture2D( uAirTable, vec2( x, row ) );
	vec4 drops = texture2D( uAirTable, vec2( x, row + ${1 / ROWS} ) );
	float rayleigh = 0.75 * ( 1.0 + mu * mu );
	float g = gas.a;
	// Henyey-Greenstein forward lobe through dust and droplets.
	float d = max( 1.0 + g * ( g - 2.0 * mu ), 0.001 );
	float mie = ( 1.0 - g * g ) * inversesqrt( d ) / d;
	vec3 light = gas.rgb * rayleigh + drops.rgb * mie;
	return 1.0 - exp( -light * drops.a );
}

vec3 scatterSky( vec3 base, float height, float mu ) {
	// Meet the ground's fog colour exactly at the horizon.
	vec2 weight = uAirRows.zw * ( uClearAir * smoothstep( 0.0, 0.085, height ) );
	if ( weight.x + weight.y <= 0.0 ) return base;
	float u = ( sqrt( max( height, 0.0 ) ) * ${WIDTH - 1}.0 + 0.5 ) / ${WIDTH}.0;
	vec3 light = base * ( 1.0 - weight.x - weight.y );
	if ( weight.x > 0.0 ) light += airLight( uAirRows.x, u, mu ) * weight.x;
	if ( weight.y > 0.0 ) light += airLight( uAirRows.y, u, mu ) * weight.y;
	return light;
}
`;

export function createAtmosphere() {
  const pixels = new Uint16Array(WIDTH * ROWS * 4);
  const table = new THREE.DataTexture(pixels, WIDTH, ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
  table.name = 'Atmospheric scattering';
  table.minFilter = table.magFilter = THREE.LinearFilter;
  const rows = new THREE.Vector4(0, 0, 0, 0);
  const clear = { value: 1 };
  const ready = new Set<SkyLookId>();
  function address(id: SkyLookId): number {
    if (id === 'space') return 0;
    const profile = WORLDS[id].sky.atmosphere;
    if (!profile) return 0;
    const row = 2 * WORLD_IDS.indexOf(id);
    if (!ready.has(id)) {
      bakeAir(profile, pixels, row);
      table.needsUpdate = true;
      ready.add(id);
    }
    return (row + 0.5) / ROWS;
  }
  return {
    uniforms: { uAirTable: { value: table }, uAirRows: { value: rows }, uClearAir: clear },
    prepare(world: SkyLookId) {
      address(world);
    },
    setLook(from: SkyLookId, to: SkyLookId, t: number) {
      const blend = from === to ? 0 : THREE.MathUtils.clamp(t, 0, 1);
      const a = from === 'space' ? 0 : WORLDS[from].sky.atmosphere?.amount ?? 0;
      const b = to === 'space' ? 0 : WORLDS[to].sky.atmosphere?.amount ?? 0;
      rows.set(blend < 1 ? address(from) : 0, blend > 0 ? address(to) : 0, a * (1 - blend), b * blend);
      clear.value = 1;
    },
    setWeather(cover: number) {
      clear.value = 1 - cover;
    },
    debug: {
      get strength() { return (rows.z + rows.w) * clear.value; },
      get profiles() { return ready.size; },
    },
    dispose() {
      table.dispose();
    },
  };
}

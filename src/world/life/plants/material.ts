/**
 * The one material family every plant is drawn with: the kit's flat-shaded paint, with
 *
 *   - a colour per plant (the instance colour multiplies the shape's own colours);
 *   - self-lit corners (`aGlow` on the shape): bulbs, gills and glass that bloom;
 *   - a cheap sway in the vertex shader, weighted by each corner's `aFlex`, which stands still
 *     with reduced motion;
 *   - a lean, a lift or a fold per plant (`aTouch`), written when the rover drives through;
 *   - a strain towards the axis of a world whose picture leans (src/contract/lean.ts), read
 *     from the bend's own uniform: it needs no number of the plants' own and is nothing
 *     where nothing leans;
 *   - plants at the edge of what is built grow out of the ground instead of popping in (on a
 *     ring, src/contract/ring.ts, by the distance to a plant's image nearest the rover: slot 5
 *     of the bend's uniform says how long the ring is).
 *
 * Every species has its own instance (its own numbers) but all share ONE program: the source
 * and the defines are the same, so a world's plants compile once, while the world loads. The
 * scene's fog and lights apply as to any painted thing.
 */
import * as THREE from 'three';
import { LEAN } from '../../../contract/lean';

/** The numbers one plant set shares between its species: the clock, the wind, where it grows in. */
export interface PlantSetUniforms {
  uTime: { value: number };
  /** Unit vector the wind blows towards, scene XZ. */
  uWind: { value: THREE.Vector2 };
  /** Plants grow in between two distances from a point: (x, z, inner, outer). */
  uFade: { value: THREE.Vector4 };
  /** The same for the species that are only drawn near: they grow in round the camera, short of where their cells change shape. */
  uFadeNear: { value: THREE.Vector4 };
}

export function plantSetUniforms(): PlantSetUniforms {
  return {
    uTime: { value: 0 },
    uWind: { value: new THREE.Vector2(0, -1) },
    uFade: { value: new THREE.Vector4(0, 0, 1e6, 2e6) },
    uFadeNear: { value: new THREE.Vector4(0, 0, 1e6, 2e6) },
  };
}

export interface PlantLook {
  /** Height of the shape, metres: a plant bends by it. */
  height: number;
  /** Metres the tip of a full-flex corner moves; how fast, radians a second; share that is a steady lean downwind. */
  swayAmount: number;
  swaySpeed: number;
  swayBias: number;
  /** How the motion divides: along the wind, across it, up and down. Ribbons flutter across; trees nod along. */
  swayMix: readonly [number, number, number];
  /** What the third touch value does: 0 lifts the head, 1 folds the plant shut. */
  fold: boolean;
  /** Share of the height at which the head begins: a lifted head rises whole, and the stalk under it stretches. */
  head: number;
  /** Scales every self-lit corner. */
  glow: number;
  /** It has no simple shape: it is drawn only near, and grows in there. */
  nearOnly?: boolean;
  roughness: number;
  metalness: number;
}

const VERTEX_PARS = /* glsl */ `
attribute vec2 aFlex;
attribute float aGlow;
attribute vec3 aTouch;
uniform float uTime;
uniform vec2 uWind;
uniform vec4 uFade;
uniform vec4 uSway;
uniform vec3 uSwayMix;
uniform vec4 uShape;
varying float vPlantGlow;
`;

/** A number as GLSL wants a float written. */
const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));

/**
 * The strain. `zemanisterBend` is the bend's uniform (src/render/bend.ts), which every built-in
 * material has once the bend is installed: slot 2 is the lean's axis and gain, slot 4 its
 * surge. It is the wave everything else leans by, so a reed bows as the lamp beside it
 * does; each corner by its own place on the plant's wave (`aFlex.y`), so the bow travels
 * along a ribbon as its sway does. With the gain 0 the plant is as it was.
 */
const VERTEX_TIDE = /* glsl */ `
	// The tide (src/contract/lean.ts): where the picture leans, a plant strains towards the axis and bows to each crest of the surge.
	if ( zemanisterBend[ 2 ].w > 0.0 ) {
		vec2 plantTo = zemanisterBend[ 2 ].xy - plantAt.xz;
		float plantFar = max( length( plantTo ), 1.0 );
		float plantTide = zemanisterBend[ 2 ].w * ${f(1 / LEAN.gain)} * ( ${f(LEAN.plants.strain)} + ${f(LEAN.plants.swell)} * zemanisterBend[ 4 ].z * sin( zemanisterBend[ 4 ].x + plantFar * ${f(LEAN.wave)} + aFlex.y * ${f(LEAN.plants.lag)} ) ) * aFlex.x * plantTall;
		plantPush.xz += plantTo * ( plantTide / plantFar );
		plantPush.y -= ${f(LEAN.plants.droop)} * plantTide;
	}`;

/**
 * The fade's distance on a ring (src/contract/ring.ts). Slot 5 of the same uniform holds the
 * ring's radius in its second number (0 wherever no ring is on show). A plant across an end
 * of the strip stands one length from the point the fade is measured from and is drawn
 * beside it, so along the ring the distance is taken to the plant's nearest image: no plant
 * shrinks away or grows in at the carry. With the radius 0 the distance is as it was.
 */
const VERTEX_LAP = /* glsl */ `
	if ( zemanisterBend[ 5 ].y > 0.0 ) {
		float plantLap = 6.283185307179586 * zemanisterBend[ 5 ].y;
		plantOff.y -= plantLap * floor( plantOff.y / plantLap + 0.5 );
	}`;

/** What is done to every corner: with the strain and the ring's fade where the bend's uniform is there to read (`tide`), without them otherwise. */
const vertexMain = (tide: boolean): string => /* glsl */ `
vPlantGlow = aGlow * uShape.z;
#ifdef USE_INSTANCING
	vec3 plantX = instanceMatrix[0].xyz;
	vec3 plantY = instanceMatrix[1].xyz;
	vec3 plantZ = instanceMatrix[2].xyz;
	vec3 plantAt = instanceMatrix[3].xyz;
	float plantScale = length( plantY );
	float plantHigh = clamp( position.y / uShape.x, 0.0, 1.0 );
	float plantLever = plantHigh * plantHigh;
	float plantFold = aTouch.z * uShape.y;
	float plantLift = aTouch.z * ( 1.0 - uShape.y ) * clamp( plantHigh / uShape.w, 0.0, 1.0 );
	transformed.xz *= 1.0 - plantFold * aFlex.x * 0.82;
	transformed.y += plantFold * aFlex.x * uShape.x * 0.14 + plantLift * uShape.x;
	float plantPhase = dot( plantAt.xz, vec2( 0.47, 0.31 ) ) + aFlex.y;
	float plantBeat = uTime * uSway.y;
	float plantReach = uSway.x * aFlex.x * plantScale;
	vec3 plantPush = vec3( 0.0 );
	plantPush.xz = uWind * plantReach * ( uSway.z + uSwayMix.x * sin( plantBeat + plantPhase ) )
		+ vec2( - uWind.y, uWind.x ) * plantReach * uSwayMix.y * sin( plantBeat * 1.31 + plantPhase * 1.7 + 1.3 );
	plantPush.y = plantReach * uSwayMix.z * cos( plantBeat * 0.83 + plantPhase * 1.3 );
	float plantTall = uShape.x * plantScale;
	float plantLean = min( length( aTouch.xy ), 1.0 );
	plantPush.xz += aTouch.xy * plantLever * plantTall;
	plantPush.y -= ( 1.0 - sqrt( 1.0 - plantLean * plantLean * 0.97 ) ) * plantLever * plantTall;${tide ? VERTEX_TIDE : ''}
	transformed += vec3( dot( plantPush, plantX ) / dot( plantX, plantX ), dot( plantPush, plantY ) / dot( plantY, plantY ), dot( plantPush, plantZ ) / dot( plantZ, plantZ ) );
	vec2 plantOff = plantAt.xz - uFade.xy;${tide ? VERTEX_LAP : ''}
	transformed *= 1.0 - smoothstep( uFade.z, uFade.w, length( plantOff ) );
#endif
`;

const FRAGMENT_PARS = /* glsl */ `
varying float vPlantGlow;
`;

// After the tone curve, as the kit's glow() material is: only these corners stand above white.
const FRAGMENT_GLOW = /* glsl */ `
#ifdef USE_COLOR
	gl_FragColor.rgb = mix( gl_FragColor.rgb, vColor.rgb * max( vPlantGlow, 1.0 ), clamp( vPlantGlow, 0.0, 1.0 ) );
#endif
`;

export class PlantMaterial extends THREE.MeshStandardMaterial {
  private readonly sway = { value: new THREE.Vector4() };
  private readonly swayMix = { value: new THREE.Vector3() };
  private readonly shape = { value: new THREE.Vector4() };
  private readonly mix: readonly [number, number, number];
  private readonly nearOnly: boolean;

  constructor(
    private readonly shared: PlantSetUniforms,
    look: PlantLook,
  ) {
    super({ color: '#ffffff', vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: look.roughness, metalness: look.metalness });
    this.mix = look.swayMix;
    this.nearOnly = look.nearOnly === true;
    this.sway.value.set(look.swayAmount, look.swaySpeed, look.swayBias, 0);
    this.swayMix.value.set(look.swayMix[0], look.swayMix[1], look.swayMix[2]);
    this.shape.value.set(Math.max(0.05, look.height), look.fold ? 1 : 0, look.glow, Math.min(1, Math.max(0.05, look.head)));
  }

  /** Reduced motion: the steady lean stays, the movement goes. */
  setStill(still: boolean): void {
    if (still) this.swayMix.value.set(0, 0, 0);
    else this.swayMix.value.set(this.mix[0], this.mix[1], this.mix[2]);
  }

  /** Brightness of the self-lit corners (a pack may pulse it). */
  setGlow(gain: number): void {
    this.shape.value.z = gain;
  }

  override onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms): void {
    // Has the bend put its uniform into three's `common` chunk? One answer for the whole page, so the one program stays one.
    const tide = THREE.ShaderChunk.common.includes('zemanisterBend');
    shader.uniforms.uTime = this.shared.uTime;
    shader.uniforms.uWind = this.shared.uWind;
    shader.uniforms.uFade = this.nearOnly ? this.shared.uFadeNear : this.shared.uFade;
    shader.uniforms.uSway = this.sway;
    shader.uniforms.uSwayMix = this.swayMix;
    shader.uniforms.uShape = this.shape;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexMain(tide)}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>\n${FRAGMENT_GLOW}`);
  }

  /** One program for every plant, whatever its numbers. */
  override customProgramCacheKey(): string {
    return 'zemanister-plant';
  }
}

/** The material of one species. */
export function plantMaterial(shared: PlantSetUniforms, look: PlantLook, still: boolean): PlantMaterial {
  const material = new PlantMaterial(shared, look);
  material.setStill(still);
  return material;
}

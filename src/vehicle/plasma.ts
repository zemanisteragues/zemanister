/**
 * One bank of nozzles, one draw. Each instance encloses a short column of plasma.
 * The front face of the cylinder gives the entry point of the camera ray. Integrating
 * emission up to the far wall or cap keeps the core round even looking straight up a jet.
 * The shell follows a travelling ripple around a train of stationary shock diamonds.
 *
 * The rig supplies the actual thrust and the garage colours. Its metal picks up some
 * of the same light through the spill uniform, without adding a light to every material
 * in the world. See rover-boost-flare and rover-hop-flare on ctx.rover.group.
 */
import * as THREE from 'three';
import { BEND_PARS, BEND_UNIFORM } from '../render/bend';
import { EXHAUST } from './garage';

type Nozzle = readonly [number, number, number];
type Fuel = (typeof EXHAUST)[keyof typeof EXHAUST];
/** Radius of the enclosing volume in metres, large enough for the widest garage jet. */
const RADIUS = 0.18;

const VERTEX = /* glsl */ `
  uniform float uLength;
  varying vec3 vEntry;
  varying vec3 vRay;
  varying float vPhase;
  ${BEND_PARS}
  void main() {
    mat4 nozzle = modelViewMatrix * instanceMatrix;
    vEntry = vec3(position.xy, position.z * uLength);
    vec4 mv = nozzle * vec4(vEntry, 1.0);
    // Each nozzle is rigid. Row multiplication undoes its rotation into view space.
    vRay = mv.xyz * mat3(nozzle);
    vPhase = float(gl_InstanceID) * 2.4;
    gl_Position = projectionMatrix * zemanisterBent(mv);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uTint;
  uniform vec3 uCore;
  uniform float uRadius;
  uniform float uLength;
  uniform float uPower;
  uniform float uTime;
  uniform int uSteps;
  varying vec3 vEntry;
  varying vec3 vRay;
  varying float vPhase;
  void main() {
    vec3 ray = normalize(vRay);
    float a = max(dot(ray.xy, ray.xy), 0.000001);
    float b = dot(vEntry.xy, ray.xy);
    float c = dot(vEntry.xy, vEntry.xy) - ${RADIUS * RADIUS};
    float wall = (sqrt(max(0.0, b*b - a*c)) - b) / a;
    float cap = (ray.z < 0.0 ? vEntry.z : uLength - vEntry.z) / max(abs(ray.z), 0.000001);
    float stride = max(0.0, min(wall, cap)) / float(uSteps);
    vec2 light = vec2(0.0);
    for (int i = 0; i < uSteps; i++) {
      vec3 p = vEntry + ray * ((float(i) + 0.5) * stride);
      float t = clamp(p.z / uLength, 0.0, 1.0);
      float phase = 39.0 * t - uTime * 22.0 + vPhase;
      float shock = 0.5 + 0.5 * cos(22.0 * t + 0.3 * sin(phase));
      vec2 offset = vec2(sin(phase * 0.46), cos(phase * 0.61)) * (0.024 * t * t);
      float width = uRadius * (0.6 + 0.56 * shock) * (1.0 - 0.62 * t);
      float r2 = dot(p.xy - offset, p.xy - offset) / (width * width);
      float fade = (1.0 - smoothstep(0.15, 1.0, t)) * (1.0 - smoothstep(0.012, ${RADIUS * RADIUS}, dot(p.xy, p.xy)));
      light.x += fade * exp(-0.78 * r2) * (1.0 + 0.17 * sin(phase + r2));
      light.y += fade * exp(-4.0 * r2) * (0.06 + 0.94 * shock * shock) * (1.0 - t);
    }
    // Limit the optical depth down the barrel without clipping the HDR colour.
    light = 1.0 - exp(-light * stride * vec2(7.0, 18.0));
    vec3 hot = mix(uCore, vec3(1.0), 0.55);
    vec3 emission = 1.6 * light.x * uTint + 5.4 * light.y * hot;
    gl_FragColor = vec4(emission * uPower, 1.0);
    #include <colorspace_fragment>
  }
`;

export class Plasma {
  readonly mesh: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  readonly spill = { value: new THREE.Color(0) };
  private readonly uniforms = {
    zemanisterBend: BEND_UNIFORM,
    uTint: { value: new THREE.Color() },
    uCore: { value: new THREE.Color() },
    uRadius: { value: 0 },
    uLength: { value: 1 },
    uPower: { value: 0 },
    uTime: { value: 0 },
    uSteps: { value: 12 },
  };
  private readonly reach: number;

  constructor(nozzles: readonly Nozzle[], bank: 'hop' | 'boost') {
    const down = bank === 'hop';
    this.reach = down ? 0.95 : 1.55;
    const volume = new THREE.CylinderGeometry(RADIUS, RADIUS, 1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(volume, material, nozzles.length);
    this.mesh.name = `rover-${bank}-flare`;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    const pose = new THREE.Matrix4().makeRotationX(down ? Math.PI / 2 : 0);
    nozzles.forEach(([x, y, z], i) => this.mesh.setMatrixAt(i, pose.setPosition(x, y, z)));
    this.setFuel(EXHAUST.ion);
  }

  setFuel(fuel: Fuel): void {
    this.uniforms.uTint.value.set(fuel.colour);
    this.uniforms.uCore.value.set(fuel.core);
    this.uniforms.uRadius.value = fuel.radius + 0.01;
  }

  fire(power: number, seconds: number, detail: number): void {
    const u = this.uniforms;
    this.mesh.visible = power > 0.02;
    u.uPower.value = this.mesh.visible ? power : 0;
    this.spill.value.copy(u.uTint.value).multiplyScalar(u.uPower.value);
    if (!this.mesh.visible) return;
    u.uLength.value = 0.12 + this.reach * power;
    u.uTime.value = seconds;
    u.uSteps.value = detail < 0.5 ? 6 : detail < 1 ? 9 : 12;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

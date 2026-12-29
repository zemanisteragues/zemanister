import * as THREE from 'three';

const RADIUS = 1.13;
const TRACK = 3.3;
const PERIOD = 540;

/** Disc intersection area as a fraction of the solar disc, in solar radii. */
export function obscuration(distance: number): number {
  const d = Math.abs(distance);
  // Avoid acos rounding past ±1 exactly at either contact.
  if (d >= RADIUS + 1 - 1e-8) return 0;
  if (d <= RADIUS - 1 + 1e-8) return 1;
  const chord = (1 + d * d - RADIUS * RADIUS) / (2 * d);
  const segment = Math.acos(chord) - d * Math.sqrt(Math.max(0, 1 - chord * chord));
  return (segment + RADIUS * RADIUS * Math.acos((d - chord) / RADIUS)) / Math.PI;
}

export function createEclipse(sun: Readonly<THREE.Vector3>, reduced: boolean) {
  const tangent = new THREE.Vector3(sun.z, 0, -sun.x).normalize();
  tangent.y = 0.16;
  tangent.addScaledVector(sun, -tangent.dot(sun)).normalize();
  const direction = new THREE.Vector3();
  const disc = new THREE.Vector4(0, 1, 0, 0);
  let phase = 0;
  let seconds = 0;
  let waiting = PERIOD;
  let cover = 0;
  let fade = 0;
  function start(command: { phase?: number; seconds?: number }) {
    const fixed = command.phase;
    seconds = 0;
    phase = 0;
    waiting = PERIOD;
    if (fixed !== undefined && Number.isFinite(fixed)) phase = THREE.MathUtils.clamp(fixed, 0, 1);
    else if (reduced) phase = 0.5;
    else seconds = command.seconds && Number.isFinite(command.seconds) && command.seconds > 0 ? command.seconds : 60;
  }
  return {
    disc,
    start,
    debug: {
      get phase() { return phase; },
      get coverage() { return cover; },
      get moving() { return seconds > 0; },
    },
    update(dt: number, automatic: boolean) {
      if (seconds > 0) {
        phase = Math.min(1, phase + dt / seconds);
        if (phase >= 1) seconds = 0;
      } else if (automatic && !reduced && (phase === 0 || phase === 1)) {
        waiting -= dt;
        if (waiting <= 0) start({});
      }
    },
    apply(radiusDegrees: number, sphere: number) {
      const radius = THREE.MathUtils.degToRad(radiusDegrees);
      const offset = (2 * phase - 1) * TRACK;
      fade = radius > 0 ? (1 - sphere) * (1 - THREE.MathUtils.smoothstep(Math.abs(offset), 2.15, TRACK)) : 0;
      cover = fade * obscuration(offset);
      if (fade > 0) {
        direction.copy(sun).addScaledVector(tangent, Math.tan(offset * radius)).normalize();
        disc.set(direction.x, direction.y, direction.z, radius * RADIUS);
      } else disc.w = 0;
      return cover;
    },
    get fade() { return fade; },
  };
}

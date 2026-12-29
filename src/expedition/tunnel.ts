/** Transferable, deterministic meshes. Each facet gets its own normal at upload. */
export interface Shell {
  xyz: Float32Array;
  color: Float32Array;
}
export function shell(seed: number, detailed: boolean): Shell {
  const rings = detailed ? 88 : 48;
  const sides = detailed ? 36 : 24;
  const points = new Float32Array((rings + 1) * sides * 3);
  const xyz = new Float32Array(rings * sides * 18);
  const color = new Float32Array(xyz.length);
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  }
  let j = 0;
  for (let k = 0; k <= rings; k++) {
    const z = 16 - (82 * k) / rings;
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides;
      const ridge = Math.sin(z * 0.43 + Math.cos(a * 3)) * 0.9;
      const r = 1.12 + ridge * 0.06 + rand() * 0.09;
      points[j++] = (10.8 + Math.cos(a * 5 + z * 0.2)) * r * Math.cos(a);
      points[j++] = 4.3 + Math.sin(a) * r * (Math.sin(a) < 0 ? 4.6 : 7.7);
      points[j++] = z + (rand() - 0.5) * 0.64;
    }
  }
  j = 0;
  function facet(a: number, b: number, c: number) {
    const band = Math.sin(points[a + 2] * 0.78 + points[a + 1] * 1.4);
    const hue = Math.max(0, band) ** 5;
    const shade = 0.6 + 0.5 * rand();
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      xyz[j] = points[p];
      color[j++] = shade * (0.055 + 0.05 * hue);
      xyz[j] = points[p + 1];
      color[j++] = shade * (0.094 + 0.11 * hue);
      xyz[j] = points[p + 2];
      color[j++] = shade * (0.21 + 0.15 * hue);
    }
  }
  for (let k = 0; k < rings; k++)
    for (let i = 0; i < sides; i++) {
      const a = (k * sides + i) * 3;
      const b = (k * sides + ((i + 1) % sides)) * 3;
      facet(a, b, b + sides * 3);
      facet(b + sides * 3, a + sides * 3, a);
    }
  return { xyz, color };
}

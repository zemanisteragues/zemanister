/**
 * A burst of light: a few rings that race outwards from a point and fade. One Burst is reused
 * for every celebration at its attraction and draws nothing while idle.
 */
import * as THREE from 'three';
import { holo } from '../../materials';

const RINGS = 3;
/** Seconds each ring starts after the one before. */
const STAGGER = 0.12;
const LIFE = 0.75;

export class Burst {
  readonly object = new THREE.Group();
  private readonly geometry = new THREE.RingGeometry(0.9, 1, 40, 1);
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private age = Infinity;
  private from = 1;
  private to = 2;

  /**
   * @param color Colour of the light.
   * @param still Reduced motion: the rings do not travel, they only fade.
   */
  constructor(
    color: string,
    private readonly still: boolean,
  ) {
    for (let i = 0; i < RINGS; i++) {
      const material = holo(color, 1).clone();
      const ring = new THREE.Mesh(this.geometry, material);
      ring.visible = false;
      this.materials.push(material);
      this.rings.push(ring);
      this.object.add(ring);
    }
    this.object.name = 'park-burst';
  }

  /** Rings grow from radius `from` to `to` in the object's local XY plane. */
  fire(from: number, to: number): void {
    this.from = from;
    this.to = this.still ? from : to;
    this.age = 0;
  }

  update(dt: number): void {
    if (this.age === Infinity) return;
    this.age += dt;
    let alive = false;
    for (let i = 0; i < RINGS; i++) {
      const t = (this.age - i * STAGGER) / LIFE;
      const ring = this.rings[i];
      // With reduced motion a single ring glows and fades in place.
      const show = t >= 0 && t < 1 && (!this.still || i === 0);
      ring.visible = show;
      if (!show) {
        if (t < 1) alive = true;
        continue;
      }
      alive = true;
      const ease = 1 - (1 - t) * (1 - t);
      ring.scale.setScalar(this.from + (this.to - this.from) * ease);
      this.materials[i].opacity = (1 - t) * (this.still ? 0.5 : 0.9);
    }
    if (!alive) this.age = Infinity;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.object.removeFromParent();
  }
}

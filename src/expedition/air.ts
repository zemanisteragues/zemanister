/** Reuse one falloff for pools of light, beacon aureoles and the boot shadow.
 * Per-particle drift and suit wash are evaluated by the vertex shader.
 */
import * as THREE from 'three';
import type { GameContext } from '../types';
import type { Mission } from './log';

export function air(ctx: GameContext, scene: THREE.Scene, gates: THREE.Group[], id: Mission) {
  const bytes = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const r2 = (((i % 64) - 31.5) ** 2 + (Math.floor(i / 64) - 31.5) ** 2) / 1024;
    bytes.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r2) ** 3)], i * 4);
  }
  const map = new THREE.DataTexture(bytes, 64, 64);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, color: 0x000314, transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  shadow.rotation.x = -Math.PI / 2;
  if (id !== 'fold') scene.add(shadow);
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  const glow = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    color: id === 'cave' ? 0xff79ba : id === 'fold' ? 0xffb35f : 0x21c4ec,
    opacity: 0.38,
  });
  for (const gate of gates) {
    const halo = new THREE.Mesh(haloGeo, glow);
    halo.position.z = 0.15;
    halo.scale.setScalar(id === 'fold' ? 10.5 : 6);
    gate.add(halo);
  }
  const count = ctx.quality.settings.tier === 'low' ? 100 : 390;
  const dots = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    dots[i * 3] = 9.3 * Math.sin(i * 127.5);
    dots[i * 3 + 1] = 5 + 5 * Math.sin(i * 0.37);
    dots[i * 3 + 2] = 10 - 62 * ((i * 0.61803399) % 1);
  }
  const dust = new THREE.BufferGeometry();
  dust.setAttribute('position', new THREE.BufferAttribute(dots, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 1.9,
    sizeAttenuation: false,
    color: id === 'cave' ? 0x62fff6 : 0xffd5a3,
    transparent: true,
    opacity: 0.69,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const time = { value: 0 },
    position = { value: new THREE.Vector3() };
  dustMat.onBeforeCompile = (shader) => {
    shader.uniforms.jetTime = time;
    shader.uniforms.jetPosition = position;
    shader.vertexShader =
      'uniform float jetTime; uniform vec3 jetPosition;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      transformed.x+=sin(jetTime*0.5+position.z)*0.52;
      transformed.y=mod(position.y+jetTime*(0.37+0.19*sin(position.x*2.)),10.);
      vec3 fromSuit=transformed-jetPosition;
      transformed+=fromSuit*exp(-dot(fromSuit,fromSuit)*0.25)*1.5;
    `,
      );
  };
  const particles = new THREE.Points(dust, dustMat);
  scene.add(particles);
  return {
    tick(eye: THREE.Vector3, age: number) {
      time.value = ctx.reducedMotion ? 0 : age;
      position.value.copy(eye);
      shadow.position.set(eye.x, 0.16, eye.z);
      shadow.scale.setScalar(2.3 + 0.56 * eye.y);
      material.opacity = 0.82 / (1 + 0.31 * eye.y);
      particles.visible = !ctx.quality.pressure;
    },
    dispose() {
      map.dispose();
      haloGeo.dispose();
      glow.dispose();
      shadow.removeFromParent();
      shadow.geometry.dispose();
      material.dispose();
    },
  };
}

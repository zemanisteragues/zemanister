/** Side missions replace the surface draw, including its post chain. Keep the rover simulation
 * and the DOM controls on the original canvas. The optional second backend owns only its canvas.
 */
import type * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { BEND } from '../render/bend';
import type { GameContext } from '../types';

export async function makeView(ctx: GameContext, scene: THREE.Scene, eye: THREE.PerspectiveCamera, gpu: boolean) {
  const { renderer, canvas } = ctx;
  let next: WebGPURenderer | undefined;
  const stored = new Float32Array(BEND.length);
  let dead = false;
  function fallback() {
    const old = next;
    next = undefined;
    if (!old) return;
    old.domElement.remove();
    old.dispose();
  }
  if (gpu && navigator.gpu) {
    try {
      const { WebGPURenderer } = await import('three/webgpu');
      next = new WebGPURenderer({ antialias: false });
      await next.init();
      if (!(next.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) fallback();
      if (next) {
        next.onDeviceLost = fallback;
        Object.assign(next.domElement.style, {
          position: 'fixed',
          inset: '0',
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        });
        next.domElement.setAttribute('aria-hidden', 'true');
        await next.compileAsync(scene, eye);
      }
    } catch {
      fallback();
    }
  }
  if (!next) await renderer.compileAsync(scene, eye);
  let width = 0,
    height = 0;
  function render() {
    if (dead) return;
    if (width !== canvas.width || height !== canvas.height) {
      width = canvas.width;
      height = canvas.height;
      eye.aspect = width / Math.max(1, height);
      eye.updateProjectionMatrix();
      next?.setSize(width, height, false);
    }
    if (next) {
      try {
        if (!next.domElement.isConnected) canvas.after(next.domElement);
        next.domElement.style.visibility = canvas.style.visibility;
        next.render(scene, eye);
        renderer.info.render.calls = next.info.render.drawCalls;
        renderer.info.render.triangles = next.info.render.triangles;
        return;
      } catch {
        fallback();
      }
    }
    // The Wheel and black hole have their own local coordinate transforms.
    stored.set(BEND);
    BEND.fill(0);
    try {
      renderer.render(scene, eye);
    } finally {
      BEND.set(stored);
    }
  }
  return {
    get canvas() {
      return next?.domElement ?? canvas;
    },
    get webgpu() {
      return !!next;
    },
    render,
    dispose() {
      dead = true;
      fallback();
    },
  };
}

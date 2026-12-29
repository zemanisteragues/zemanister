/** Keep CPU sources for context restoration and game state for a return visit.
 * Only the GPU copies of explicitly registered world-private maps can be evicted.
 * Materials, shared atlases, render targets and live drawables stay intact.
 */
import type { Texture, WebGLRenderer } from 'three';
import type { GameContext, WorldId } from '../types';

const owners = new WeakMap<WebGLRenderer, WorldTextures>();
const capacity = { high: 5, medium: 3, low: 2 };
export function retainMap(ctx: GameContext, id: WorldId, texture: Texture) {
  owners.get(ctx.renderer)?.add(id, texture);
}

export class WorldTextures {
  private readonly maps = new Map<WorldId, Set<Texture>>();
  private readonly recent = new Set<WorldId>();
  private readonly cold = new Set<WorldId>();
  private readonly uploads = new Map<WorldId, Promise<boolean>>();
  private released = 0;
  private restored = 0;
  constructor(private ctx: GameContext) {
    owners.set(ctx.renderer, this);
  }
  add(id: WorldId, texture: Texture) {
    if (texture.isRenderTargetTexture || texture.width < 128) return;
    if (!this.maps.has(id)) this.maps.set(id, new Set());
    this.maps.get(id)!.add(texture);
  }
  forget(id: WorldId) {
    this.maps.delete(id);
    this.recent.delete(id);
    this.cold.delete(id);
    this.uploads.delete(id);
  }
  /** Only a camera arrival changes the working set. Looking at the map cannot displace it. */
  shown(id: WorldId) {
    this.recent.delete(id);
    this.recent.add(id);
    this.cold.delete(id);
    while (this.recent.size > capacity[this.ctx.quality.settings.tier]) {
      const oldest = this.recent.values().next().value!;
      this.recent.delete(oldest);
      const maps = this.maps.get(oldest);
      if (!maps || this.uploads.has(oldest)) continue;
      this.cold.add(oldest);
      for (const tex of maps) {
        if (!this.ctx.renderer.properties.has(tex)) continue;
        tex.dispose();
        this.released++;
      }
    }
  }
  /** Warm a returning world's maps under the travel curtain, one per frame.
   * A direct debug teleport can bypass the curtain. Three then uploads on use.
   */
  restore(id: WorldId): Promise<boolean> | undefined {
    if (!this.cold.has(id)) return;
    const active = this.uploads.get(id);
    if (active) return active;
    const maps = this.maps.get(id);
    if (!maps) return;
    const run = async () => {
      for (const tex of maps) {
        if (this.maps.get(id) !== maps) return false;
        if (!this.cold.has(id)) break;
        if (!this.ctx.renderer.properties.has(tex)) {
          this.ctx.renderer.initTexture(tex);
          this.restored++;
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
      }
      if (this.maps.get(id) !== maps) return false;
      this.cold.delete(id);
      return true;
    };
    const work = run().finally(() => {
      if (this.uploads.get(id) === work) this.uploads.delete(id);
    });
    this.uploads.set(id, work);
    return work;
  }
  stats() {
    return { released: this.released, restored: this.restored, cold: [...this.cold] };
  }
}
export function residency(ctx: GameContext) {
  return owners.get(ctx.renderer)?.stats();
}

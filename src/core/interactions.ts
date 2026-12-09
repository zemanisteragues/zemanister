import type { GameContext, Interactable, InteractionApi, System, ZoneId } from '../types';

/** A focused item stays focused until the rover is this much further than its radius. */
const HYSTERESIS = 1.12;

/**
 * Decides which interactable the rover is "at" and which zone it is in.
 * Emits interact:focus / interact:blur / interact:activate and zone:enter / zone:leave.
 */
export class Interactions implements InteractionApi, System {
  private readonly items: Interactable[] = [];
  private current: Interactable | null = null;
  private ctx: GameContext | null = null;
  /**
   * Items the rover stood on when a countdown ran out. They stay out of reach until the rover
   * has left them once or the run is over: the card of the pad that started a run must not come
   * back under the clock, and a second press there must not throw the run away.
   */
  private readonly held: Interactable[] = [];

  get focused(): Interactable | null {
    return this.current;
  }

  get all(): readonly Interactable[] {
    return this.items;
  }

  attach(ctx: GameContext): void {
    this.ctx = ctx;
    ctx.events.on('action:interact', () => this.activate());
  }

  add(item: Interactable): void {
    const existing = this.items.findIndex((i) => i.id === item.id);
    if (existing >= 0) {
      console.warn(`[outpost] interactable "${item.id}" registered twice — replacing`);
      this.remove(item.id);
    }
    this.items.push(item);
  }

  remove(id: string): void {
    const i = this.items.findIndex((item) => item.id === id);
    if (i < 0) return;
    const [item] = this.items.splice(i, 1);
    const held = this.held.indexOf(item);
    if (held >= 0) this.held.splice(held, 1);
    if (this.current === item) this.setFocus(null);
  }

  /** Activate the focused item, as if the visitor pressed the interact key. */
  activate(): void {
    const ctx = this.ctx;
    const item = this.current;
    if (!ctx || !item || !ctx.state.started || ctx.state.cinematic) return;
    ctx.events.emit('interact:activate', { item });
    if (item.onActivate) item.onActivate();
    else if (item.href) openLink(item.href);
  }

  update(): void {
    const ctx = this.ctx;
    if (!ctx || !ctx.rover) return;
    const { x, z } = ctx.rover.position;

    // Nearest item whose radius contains the rover; the current one gets a little slack.
    // Nothing at all during a countdown: the rover is held on its mark, usually on the very pad
    // that started the run, and its card would sit under the numerals.
    const run = ctx.activities.current;
    const counting = run?.phase === 'countdown';
    const held = this.held;
    if (!run || counting) held.length = 0;
    let best: Interactable | null = null;
    let bestScore = Infinity;
    // Nor during a cinematic: the rover is put away, and the pad it boarded from is behind it.
    for (const item of ctx.state.cinematic ? [] : this.items) {
      const dx = item.position.x - x;
      const dz = item.position.z - z;
      const dist = Math.hypot(dx, dz);
      if (counting) {
        if (dist <= item.radius) held.push(item);
        continue;
      }
      const at = held.indexOf(item);
      if (at >= 0) {
        if (dist <= item.radius) continue;
        held.splice(at, 1);
      }
      const reach = item === this.current ? item.radius * HYSTERESIS : item.radius;
      if (dist > reach) continue;
      // Normalise by radius so a small pad inside a big area still wins when you are on it.
      const score = dist / item.radius - (item === this.current ? 0.1 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    if (best !== this.current) this.setFocus(best);

    // Zone membership, among the places of the world the rover is on.
    let zone: ZoneId | null = null;
    for (const def of ctx.worlds.current.zones) {
      const dx = def.center[0] - x;
      const dz = def.center[1] - z;
      if (dx * dx + dz * dz <= def.radius * def.radius) {
        zone = def.id;
        break;
      }
    }
    if (zone !== ctx.state.zone) {
      const previous = ctx.state.zone;
      ctx.state.zone = zone;
      if (previous) ctx.events.emit('zone:leave', { id: previous });
      if (zone) ctx.events.emit('zone:enter', { id: zone });
    }
  }

  private setFocus(next: Interactable | null): void {
    const ctx = this.ctx;
    const previous = this.current;
    this.current = next;
    if (previous) {
      previous.onBlur?.();
      ctx?.events.emit('interact:blur', { item: previous });
    }
    if (next) {
      next.onFocus?.();
      ctx?.events.emit('interact:focus', { item: next });
    }
  }
}

/** Open an external link in a new tab without handing it a reference to this window. */
export function openLink(href: string): void {
  if (href.startsWith('mailto:') || href.startsWith('tel:')) {
    window.location.href = href;
    return;
  }
  window.open(href, '_blank', 'noopener,noreferrer');
}

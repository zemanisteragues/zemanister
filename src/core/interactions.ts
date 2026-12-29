import { NO_GROUND } from '../contract/ground';
import type { GameContext, Interactable, InteractionApi, System, ZoneId } from '../types';

/** A focused item stays focused until the rover is this much further than its radius. */
const HYSTERESIS = 1.12;
const NO_ITEMS: readonly Interactable[] = [];

/**
 * Decides which interactable the rover is "at" and which zone it is in.
 * Emits interact:focus / interact:blur / interact:activate and zone:enter / zone:leave.
 *
 * Prompts reach in plan only (x and z), so a ship that stands on a pad needs a rule of its own:
 * a rover that is on or in a ship (`ctx.flight.aboard`) is offered only what a ship lists
 * (`Interactable.aboard`), a rover on the ground none of that, and a rover that flies itself
 * (`ctx.flight.way === 'rover'`) nothing at all. That is what keeps a deck's prompt from the
 * ground under it, and the ground's from a deck 40 m over it.
 *
 * The zone on record stands still while a trip between worlds is in the air
 * (`ctx.worlds.travelling`): the rover rides in a ship that has not moved, or flies over places
 * it is not at, and the place it comes down in is announced at touchdown by itself.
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
      console.warn(`[zemanister] interactable "${item.id}" registered twice — replacing`);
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
    if (!ctx || !item || !ctx.state.started || ctx.state.cinematic || ctx.expedition?.active) return;
    ctx.events.emit('interact:activate', { item });
    if (item.onActivate) item.onActivate();
    else if (item.href) openLink(item.href);
  }

  update(): void {
    const ctx = this.ctx;
    if (!ctx || !ctx.rover) return;
    const { x, y, z } = ctx.rover.position;
    // Under a deck (a world of decks only): the rover is falling past it, or being swept in
    // under Saturn's rings. Nothing up on the deck is in reach from down there, and the place
    // on record stands until the rover is back on top or recalled.
    const floor = ctx.worlds.current.surface === 'platforms' ? ctx.terrain.heightAt(x, z) : NO_GROUND;
    const under = floor > NO_GROUND + 1 && y < floor - 1;

    // Nearest item whose radius contains the rover; the current one gets a little slack.
    // Nothing at all during a countdown: the rover is held on its mark, usually on the very pad
    // that started the run, and its card would sit under the numerals.
    const run = ctx.activities.current;
    const counting = run?.phase === 'countdown';
    const held = this.held;
    if (!run || counting) held.length = 0;
    let best: Interactable | null = null;
    let bestScore = Infinity;
    // An offer that rides with the rover (`yields`) is at no distance at all, so by the score
    // below it would beat every pad, board and the rocket for as long as it lasts, and the
    // slack of the item in focus would keep it there. It is ranked apart and taken only where
    // the rover is at nothing else.
    let rider: Interactable | null = null;
    let riderScore = Infinity;
    let elsewhere = false;
    // Aboard a ship only what the ship lists, on the ground none of that, flying itself nothing (see the note on the class).
    const flight = ctx.flight;
    const aboard = flight?.aboard != null;
    const solo = flight?.way === 'rover';
    // Nor during a cinematic: the rover is put away, and the pad it boarded from is behind it.
    for (const item of ctx.state.cinematic || under || ctx.expedition?.active ? NO_ITEMS : this.items) {
      if (solo || aboard !== (item.aboard === true)) continue;
      const dx = item.position.x - x;
      const dz = item.position.z - z;
      const dist = Math.hypot(dx, dz);
      if (counting) {
        if (dist <= item.radius) held.push(item);
        continue;
      }
      const at = held.indexOf(item);
      if (at >= 0) {
        if (dist <= item.radius) {
          // Out of play, but the rover is on it all the same: no riding offer in its place.
          if (!item.yields) elsewhere = true;
          continue;
        }
        held.splice(at, 1);
      }
      const reach = item === this.current ? item.radius * HYSTERESIS : item.radius;
      if (dist > reach) continue;
      // Normalise by radius so a small pad inside a big area still wins when you are on it.
      const score = dist / item.radius - (item === this.current ? 0.1 : 0);
      if (item.yields) {
        if (score < riderScore) {
          riderScore = score;
          rider = item;
        }
      } else if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    if (best === null && !elsewhere) best = rider;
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
    // (Not while a trip is in the air: the place on record waits for touchdown.)
    if (!under && !ctx.worlds.travelling && zone !== ctx.state.zone) {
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

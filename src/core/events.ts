export type Handler<T> = (payload: T) => void;

type EmitArgs<T> = [T] extends [void] ? [] : [payload: T];

/** Minimal typed, synchronous event bus. Handlers run in subscription order, inside `emit`. */
export class EventBus<E extends Record<string, unknown>> {
  private readonly handlers = new Map<keyof E, Set<Handler<never>>>();

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof E>(type: K, handler: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(type, handler);
  }

  once<K extends keyof E>(type: K, handler: Handler<E[K]>): () => void {
    // A nested emit can consume this listener while it is still in the outer snapshot.
    let fired = false;
    const off = this.on(type, (payload) => {
      if (fired) return;
      fired = true;
      off();
      handler(payload);
    });
    return off;
  }

  off<K extends keyof E>(type: K, handler: Handler<E[K]>): void {
    this.handlers.get(type)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof E>(type: K, ...args: EmitArgs<E[K]>): void {
    const set = this.handlers.get(type);
    if (!set || set.size === 0) return;
    const payload = args[0] as E[K];
    // Copy so handlers may unsubscribe while we iterate.
    for (const handler of [...set]) {
      try {
        (handler as Handler<E[K]>)(payload);
      } catch (err) {
        console.error(`[zemanister] handler for "${String(type)}" threw`, err);
      }
    }
  }
}

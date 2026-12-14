/**
 * A fresh browser store for each Node test. Keep persistence across new game services
 * within a test, including a controllable write limit for the Grand Tour ghost.
 */
export function browserStore(t) {
  const values = new Map();
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, text) { values.set(key, String(text)); },
    removeItem(key) { values.delete(key); },
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: storage } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
  return storage;
}

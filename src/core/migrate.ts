/**
 * What this site keeps in the browser was first kept under names that began with "outpost."
 * (the project's first name). They begin with "zemanister." now. A visitor who came before the
 * change keeps everything that was saved (the passport, the records, the rocket's sections,
 * the settings): on the first visit after it every old value is moved to its new name, unless
 * something is already kept there, and the old name is taken away.
 *
 * It runs once, as this module is loaded, and it is the first import of src/main.ts: nothing
 * has read the storage yet. It never throws: a browser that forbids storage, or one that is
 * full, has nothing moved, and a value that could not be moved stays under its old name.
 */
const OLD = 'outpost.';
const NEW = 'zemanister.';

function move(storage: Storage): void {
  const old: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(OLD)) old.push(key);
  }
  for (const key of old) {
    try {
      const next = NEW + key.slice(OLD.length);
      const value = storage.getItem(key);
      if (value !== null && storage.getItem(next) === null) storage.setItem(next, value);
      storage.removeItem(key);
    } catch {
      // This one stays where it was.
    }
  }
}

for (const pick of [(): Storage => window.localStorage, (): Storage => window.sessionStorage]) {
  try {
    move(pick());
  } catch {
    // Storage is forbidden here: there is nothing to move.
  }
}

export {};

// Tiny local storage layer. Every module gets its own namespaced collection,
// so future modules (recipes, workouts, todos) don't collide with notes.
// Data stays on the phone. Use Settings > Export to keep a backup.

const PREFIX = 'pa:'; // "personal app"

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function collection(name) {
  const key = PREFIX + name;
  const read = () => {
    try { return JSON.parse(localStorage.getItem(key)) || []; }
    catch { return []; }
  };
  const write = items => localStorage.setItem(key, JSON.stringify(items));

  return {
    all: read,
    get: id => read().find(x => x.id === id),
    put(item) {
      const items = read();
      const i = items.findIndex(x => x.id === item.id);
      if (i >= 0) items[i] = item; else items.push(item);
      write(items);
      return item;
    },
    remove(id) { write(read().filter(x => x.id !== id)); },
  };
}

// Backup of everything this app stores, as one JSON object.
export function exportAll() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith(PREFIX)) data[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k));
  }
  return { app: 'personal-app', version: 1, exportedAt: new Date().toISOString(), data };
}

export function importAll(backup) {
  if (!backup || backup.app !== 'personal-app' || typeof backup.data !== 'object') {
    throw new Error('This file is not a backup from this app.');
  }
  for (const [name, items] of Object.entries(backup.data)) {
    localStorage.setItem(PREFIX + name, JSON.stringify(items));
  }
}

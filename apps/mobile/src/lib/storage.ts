import * as SQLite from 'expo-sqlite';
import type { StateStorage } from 'zustand/middleware';

function createMemoryStorage(): StateStorage {
  const entries = new Map<string, string>();
  return {
    getItem: (name) => entries.get(name) ?? null,
    setItem: (name, value) => {
      entries.set(name, value);
    },
    removeItem: (name) => {
      entries.delete(name);
    },
  };
}

function createSqliteStorage(): StateStorage {
  const db = SQLite.openDatabaseSync('mangashelf.db');
  db.execSync(
    'CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);',
  );
  return {
    getItem: (name) => {
      const row = db.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', [
        name,
      ]);
      return row?.value ?? null;
    },
    setItem: (name, value) => {
      db.runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [name, value]);
    },
    removeItem: (name) => {
      db.runSync('DELETE FROM kv WHERE key = ?', [name]);
    },
  };
}

export const sqliteStorage: StateStorage = (() => {
  try {
    return createSqliteStorage();
  } catch {
    return createMemoryStorage();
  }
})();

// Entries live in IndexedDB on this device. Memory holds a copy so the UI can read synchronously.
// Every keystroke also goes to a small localStorage draft, because iOS can kill the app
// before a database write finishes. The draft is replayed at the next launch.
import { isDayKey } from './lib.js';

const DRAFT = 'journal-draft';
const entries = new Map();
let db;

const done = (tx) => new Promise((ok, no) => {
  tx.oncomplete = () => ok();
  tx.onerror = tx.onabort = () => no(tx.error);
});

export async function open() {
  db = await new Promise((ok, no) => {
    const r = indexedDB.open('journal-app', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('entries', { keyPath: 'date' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  const all = await new Promise((ok, no) => {
    const r = db.transaction('entries').objectStore('entries').getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  for (const e of all) entries.set(e.date, e);
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT)); } catch { /* unreadable draft */ }
  if (draft && isDayKey(draft.date) && typeof draft.text === 'string' && draft.updatedAt > (entries.get(draft.date)?.updatedAt ?? 0)) {
    await write([draft]);
  }
}

export const all = () => [...entries.values()];
export const get = (date) => entries.get(date);

export function draft(date, text) {
  const e = { date, text, updatedAt: Date.now() };
  try { localStorage.setItem(DRAFT, JSON.stringify(e)); } catch { /* the database write still runs */ }
  return e;
}

export async function write(list) {
  for (const e of list) e.text.trim() ? entries.set(e.date, e) : entries.delete(e.date);
  const tx = db.transaction('entries', 'readwrite');
  const s = tx.objectStore('entries');
  for (const e of list) e.text.trim() ? s.put(e) : s.delete(e.date);
  await done(tx);
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT));
    if (d && list.some((e) => e.date === d.date && e.updatedAt >= d.updatedAt)) localStorage.removeItem(DRAFT);
  } catch { /* nothing to clear */ }
}

// The birthday is kept on the phone like the entries, never in the app's public code.
const BIRTHDAY = 'journal-birthday';
export const birthday = () => localStorage.getItem(BIRTHDAY);
export const setBirthday = (v) => (v ? localStorage.setItem(BIRTHDAY, v) : localStorage.removeItem(BIRTHDAY));

const BACKUP = 'journal-last-backup';
export const lastBackup = () => Number(localStorage.getItem(BACKUP)) || 0;
export const markBackup = (t) => localStorage.setItem(BACKUP, String(t));

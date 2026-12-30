// Pure logic: no DOM, no storage. Tested in test/lib.test.js.
export const GOAL = 100;

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const segmenter = globalThis.Intl?.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;

export function countWords(text) {
  let n = 0;
  for (const token of text.split(/\s+/)) {
    if (!/[\p{L}\p{N}]/u.test(token)) continue;
    // Japanese and Chinese have no spaces, so ask the system where words break.
    if (segmenter && CJK.test(token)) {
      for (const s of segmenter.segment(token)) if (s.isWordLike) n++;
    } else n++;
  }
  return n;
}

// Days are local-calendar strings, YYYY-MM-DD. Never use toISOString: it is UTC.
const pad = (n, w = 2) => String(n).padStart(w, '0');
export const dayKey = (d = new Date()) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function toDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids daylight-saving edges
}
export function addDays(key, n) {
  const d = toDate(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export const isDayKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && dayKey(toDate(k)) === k;

export function monthCells(year, month) { // month is 0-based; null = blank before the 1st
  const lead = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => dayKey(new Date(year, month, i + 1, 12)))];
}

export const onThisDay = (entries, today) => entries
  .filter((e) => e.date < today && e.date.slice(5) === today.slice(5))
  .sort((a, b) => b.date.localeCompare(a.date));

// Case, accents and curly quotes are ignored. `at` maps folded positions back to the original.
export function fold(text) {
  let out = '';
  const at = [];
  let i = 0;
  for (const ch of text) {
    const f = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase();
    for (let k = 0; k < f.length; k++) at.push(i);
    out += f;
    i += ch.length;
  }
  at.push(i);
  return { out, at };
}

export function search(entries, query) {
  const terms = [...new Set(fold(query).out.split(/\s+/).filter(Boolean))];
  if (!terms.length) return [];
  const results = [];
  for (const e of entries) {
    const { out, at } = fold(e.text);
    if (!terms.every((t) => out.includes(t))) continue;
    const hits = [];
    for (const t of terms) for (let i = out.indexOf(t); i !== -1; i = out.indexOf(t, i + t.length)) hits.push([at[i], at[i + t.length]]);
    hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    results.push({ entry: e, parts: snippet(e.text, hits) });
  }
  return results.sort((a, b) => b.entry.date.localeCompare(a.entry.date));
}

function snippet(text, hits) {
  let start = Math.max(0, hits[0][0] - 50);
  if (start) { const sp = text.slice(start, hits[0][0]).search(/\s/); if (sp !== -1) start += sp + 1; }
  const end = Math.min(text.length, Math.max(start + 170, hits[0][1]));
  const parts = [];
  let pos = start;
  if (start) parts.push({ text: '…' });
  for (const [a, b] of hits) {
    if (a < pos || b > end) continue;
    if (a > pos) parts.push({ text: text.slice(pos, a) });
    parts.push({ text: text.slice(a, b), hit: true });
    pos = b;
  }
  if (pos < end) parts.push({ text: text.slice(pos, end) });
  if (end < text.length) parts.push({ text: '…' });
  return parts;
}

// A yearly date, MM-DD. 2000 is a leap year, so 02-29 is allowed.
export const isYearDay = (v) => typeof v === 'string' && isDayKey(`2000-${v}`);
export const daysIn = (month) => new Date(2000, month, 0).getDate(); // month is 1-based

export const makeBackup = (entries, now = new Date(), birthday = null) => JSON.stringify({
  app: 'journal', version: 1, exportedAt: now.toISOString(), ...(birthday && { birthday }),
  entries: [...entries].sort((a, b) => a.date.localeCompare(b.date)),
}, null, 2);

export function readBackup(json) {
  let data;
  try { data = JSON.parse(json); } catch { throw new Error('That file is not a journal backup.'); }
  if (data?.app !== 'journal' || !Array.isArray(data.entries)) throw new Error('That file is not a journal backup.');
  if (data.version !== 1) throw new Error('That backup was made by a newer version of this app.');
  return data.entries.map((e) => {
    if (!isDayKey(e?.date) || typeof e.text !== 'string' || !e.text.trim() || !Number.isFinite(e.updatedAt)) throw new Error('That backup is damaged, so nothing was restored.');
    return { date: e.date, text: e.text, updatedAt: e.updatedAt };
  });
}

export function readBirthday(json) { // call after readBackup has accepted the file
  const { birthday } = JSON.parse(json);
  return isYearDay(birthday) ? birthday : null;
}

// A restore only adds days or replaces an older version of a day. It never deletes.
export function planRestore(current, incoming) {
  const have = new Map(current.map((e) => [e.date, e]));
  const added = [], updated = [];
  let kept = 0;
  for (const e of incoming) {
    const mine = have.get(e.date);
    if (!mine) added.push(e);
    else if (mine.text !== e.text && e.updatedAt > mine.updatedAt) updated.push(e);
    else kept++;
  }
  return { added, updated, kept };
}

import * as L from './lib.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const WEEK_MS = 7 * 864e5;
const AWAY_MS = 30 * 60e3;

// All journal text reaches the page through text nodes, never as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.filter((x) => x != null));
  return el;
}

const fmt = (key, opts) => L.toDate(key).toLocaleDateString(undefined, opts);
const long = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

// The sun fills as the day's words approach the goal.
let suns = 0;
const s = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
function sun(words, rays = false) {
  const id = `sun${suns++}`;
  const svg = s('svg', { viewBox: rays ? '-24 -24 48 48' : '-16 -16 32 32', 'aria-hidden': 'true' });
  const clip = s('clipPath', { id });
  const level = s('rect', { x: -15, width: 30, height: 30, class: 'level', 'clip-path': `url(#${id})` });
  clip.append(s('circle', { r: 14 }));
  svg.append(clip, level, s('circle', { r: 14, class: 'disc' }));
  if (rays) {
    const g = s('g', { class: 'rays' });
    for (let i = 0; i < 8; i++) g.append(s('line', { y1: -18.5, y2: -21.5, transform: `rotate(${i * 45})` }));
    svg.append(g);
  }
  svg.set = (n) => {
    level.setAttribute('y', 14 - 28 * Math.min(1, n / L.GOAL));
    svg.classList.toggle('done', n >= L.GOAL);
  };
  svg.set(words);
  return svg;
}

// Sits behind the number on a birthday, in front of that day's sun.
function cake() {
  const svg = s('svg', { viewBox: '0 0 42 42', 'aria-hidden': 'true' });
  const p = (d, cls) => s('path', { d, class: cls });
  svg.append(
    p('M21 1.5c2.6 3 2.6 6 0 6s-2.6-3 0-6z', 'flame'),
    p('M19.7 8h2.6v6h-2.6z', 'candle'),
    p('M6 17a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v17H6z', 'sponge'),
    p('M6 17a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v2.5c0 3.6-5 3.6-5 0 0 3-5 3-5 0 0 3.6-5 3.6-5 0 0 3-5 3-5 0 0 3.6-5 3.6-5 0 0 3-5 3-5 0z', 'icing'),
    p('M3 34h36a3 3 0 0 1-3 3.5H6A3 3 0 0 1 3 34z', 'plate'));
  return svg;
}

function warn(message) {
  $('alert').textContent = message;
  $('alert').hidden = !message;
}

/* ---------- saving ---------- */
let pending = null, timer;
async function flush() {
  clearTimeout(timer);
  if (!pending) return true;
  const e = pending;
  pending = null;
  try {
    await store.write([e]);
    warn('');
    return true;
  } catch {
    pending ??= e;
    warn('This entry could not be saved. Copy your text somewhere safe, then reopen the app.');
    return false;
  }
}

/* ---------- day ---------- */
let current = { name: 'day', date: L.dayKey() };

function dayView({ date }) {
  const today = L.dayKey();
  const text = pending?.date === date ? pending.text : store.get(date)?.text ?? '';
  const meterSun = sun(0, true);
  const count = h('span', { id: 'count' });
  const show = (t) => { const n = L.countWords(t); meterSun.set(n); count.textContent = plural(n, 'word'); };
  const paper = h('div', { className: 'paper' });
  paper.dataset.text = text;
  const area = h('textarea', {
    id: 'entry', value: text, autocapitalize: 'sentences', spellcheck: true,
    placeholder: date === today ? 'What happened today?' : 'What do you remember about this day?',
    'aria-label': `Entry for ${long(date)}`,
    oninput() {
      paper.dataset.text = area.value;
      show(area.value);
      pending = store.draft(date, area.value);
      clearTimeout(timer);
      timer = setTimeout(flush, 400);
    },
    onfocus() { document.body.classList.add('writing'); },
    onblur() { document.body.classList.remove('writing'); flush(); },
  });
  show(text);
  paper.append(area);
  const step = (n, label) => h('button', { textContent: label, disabled: n > 0 && date >= today, onclick: () => go({ name: 'day', date: L.addDays(date, n) }) });
  return [
    h('header', {},
      h('div', {}, h('h1', { textContent: fmt(date, { month: 'long', day: 'numeric' }) }),
        h('p', { className: 'soft', textContent: date === today ? fmt(date, { weekday: 'long' }) : fmt(date, { weekday: 'long', year: 'numeric' }) })),
      h('div', { className: 'meter' }, count, meterSun)),
    h('div', { className: 'steps' }, step(-1, '‹ Day before'), step(1, 'Day after ›')),
    paper,
    backupDue() ? h('div', { className: 'nudge' },
      h('span', { textContent: store.lastBackup() ? 'It has been over a week since your last backup.' : 'Your entries are only on this phone so far.' }),
      h('button', { className: 'text', textContent: 'Back up', onclick: () => go({ name: 'backup' }) })) : null,
  ];
}

function backupDue() {
  const last = store.lastBackup();
  const fresh = store.all().filter((e) => e.updatedAt > last).length;
  return last ? fresh > 0 && Date.now() - last > WEEK_MS : fresh >= 3;
}

/* ---------- look back ---------- */
const entryButton = (e, title, body) => h('button', { className: 'entry', onclick: () => go({ name: 'day', date: e.date }) }, h('b', { textContent: title }), body);

function backView({ year, month }) {
  const today = L.dayKey();
  const cells = L.monthCells(year, month);
  const birthday = store.birthday();
  const thisMonth = today.startsWith(cells.at(-1).slice(0, 7));
  const move = (n) => { const d = new Date(year, month + n, 1); go({ name: 'back', year: d.getFullYear(), month: d.getMonth() }); };
  const grid = h('div', { className: 'month' }, ...cells.map((key) => {
    if (!key) return h('i');
    const e = store.get(key);
    const n = e ? L.countWords(e.text) : 0;
    const party = key.slice(5) === birthday;
    const state = !e ? 'nothing written' : n >= L.GOAL ? 'done' : `unfinished, ${plural(n, 'word')}`;
    return h('button', {
      className: [n >= L.GOAL && 'full', key === today && 'now', party && 'party'].filter(Boolean).join(' '),
      disabled: key > today, 'aria-label': `${long(key)}, ${party ? 'your birthday, ' : ''}${state}`,
      onclick: () => go({ name: 'day', date: key }),
    }, e ? sun(n) : null, party ? cake() : null, h('span', { textContent: Number(key.slice(8)) }));
  }));
  const weekday = (i) => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' }); // 1 Jan 2023 was a Sunday
  const past = L.onThisDay(store.all(), today);
  return [
    h('header', {}, h('h1', { textContent: new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }),
      h('button', { className: 'text', textContent: 'Settings', onclick: () => go({ name: 'backup' }) })),
    h('div', { className: 'steps' }, h('button', { textContent: '‹ Month before', onclick: () => move(-1) }), h('button', { textContent: 'Month after ›', disabled: thisMonth, onclick: () => move(1) })),
    h('div', { className: 'week', 'aria-hidden': 'true' }, ...Array.from({ length: 7 }, (_, i) => h('span', { textContent: weekday(i) }))),
    grid,
    h('p', { className: 'key soft', textContent: `A full sun is a day with ${L.GOAL} words. Tap any day to read it or fill it in.` }),
    h('h2', { textContent: 'On this day' }),
    ...(past.length ? past.map((e) => entryButton(e, e.date.slice(0, 4), h('q', { className: 'clip', textContent: e.text })))
      : [h('p', { className: 'soft', textContent: `What you wrote on ${fmt(today, { month: 'long', day: 'numeric' })} in past years will show up here.` })]),
  ];
}

/* ---------- search ---------- */
let query = '';
function searchView() {
  const out = h('div', { 'aria-live': 'polite' });
  const run = () => {
    const found = L.search(store.all(), query);
    out.replaceChildren(...(!query.trim() ? [h('p', { className: 'soft', textContent: 'Find a day by a word, a person or a place.' })]
      : !found.length ? [h('p', { className: 'soft', textContent: 'No days match that.' })]
        : [h('p', { className: 'soft', textContent: plural(found.length, 'day') }),
          ...found.slice(0, 200).map(({ entry, parts }) => entryButton(entry, long(entry.date),
            h('q', {}, ...parts.map((p) => (p.hit ? h('mark', { textContent: p.text }) : p.text)))))]));
  };
  run();
  return [
    h('header', {}, h('h1', { textContent: 'Search' })),
    h('input', { id: 'search', type: 'search', value: query, 'aria-label': 'Search your entries', placeholder: 'Search', autocomplete: 'off', enterKeyHint: 'search',
      oninput(e) { query = e.target.value; run(); },
      onkeydown(e) { if (e.key === 'Enter') e.target.blur(); } }),
    out,
  ];
}

/* ---------- backup ---------- */
function backupView() {
  const last = store.lastBackup();
  const entries = store.all();
  const note = h('p', { role: 'status', className: 'soft' });
  const plan = h('div', { className: 'stack' });
  const picker = h('input', { id: 'restore-file', type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: pick });

  async function pick() {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    plan.replaceChildren();
    try {
      const json = await file.text();
      const p = L.planRestore(store.all(), L.readBackup(json));
      // A birthday already set here wins over the one in the file.
      const birthday = store.birthday() ? null : L.readBirthday(json);
      const list = [...p.added, ...p.updated];
      if (!list.length && !birthday) { note.textContent = 'Everything in that backup is already here.'; return; }
      note.textContent = '';
      plan.replaceChildren(
        h('p', { textContent: `This will add ${plural(p.added.length, 'day')} and replace ${plural(p.updated.length, 'day')} with a newer version. ${p.kept ? `${plural(p.kept, 'day')} will stay as they are.` : ''}${birthday ? ' It will also bring back your birthday.' : ''}` }),
        h('div', { className: 'row' },
          h('button', { className: 'primary', textContent: 'Restore', async onclick() {
            try { await store.write(list); if (birthday) store.setBirthday(birthday); go({ name: 'backup' }); view.querySelector('[role=status]').textContent = `Restored ${plural(list.length, 'day')}.`; }
            catch { note.textContent = 'The restore did not finish. Please try again.'; }
          } }),
          h('button', { className: 'second', textContent: 'Cancel', onclick: () => plan.replaceChildren() })));
    } catch (err) { note.textContent = err.message; }
  }

  async function save() {
    const at = Date.now();
    const json = L.makeBackup(store.all(), new Date(), store.birthday());
    const name = `journal-backup-${L.dayKey()}`;
    const files = [new File([json], `${name}.json`, { type: 'application/json' }), new File([json], `${name}.txt`, { type: 'text/plain' })];
    const file = files.find((f) => navigator.canShare?.({ files: [f] }));
    try {
      if (file) await navigator.share({ files: [file] });
      else {
        const url = URL.createObjectURL(files[0]);
        h('a', { href: url, download: files[0].name }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60e3);
      }
      store.markBackup(at);
      go({ name: 'backup' });
    } catch (err) {
      note.textContent = err.name === 'AbortError' ? 'No backup was made.' : 'The backup could not be shared. Please try again.';
    }
  }

  return [
    h('header', {}, h('h1', { textContent: 'Settings' }), h('button', { className: 'text', textContent: 'Done', onclick: () => go(monthOf(L.dayKey())) })),
    h('div', { className: 'stack' },
      h('h2', { textContent: 'Backup' }),
      h('p', { textContent: 'Your entries are kept only on this device. If you lose it, or delete the app, a backup is the only way to get them back.' }),
      h('p', { className: 'soft', textContent: `${plural(entries.length, 'day')} written. ${last ? `Last backup ${new Date(last).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.` : 'No backup yet.'}` }),
      h('button', { id: 'backup-now', className: 'primary', textContent: 'Back up now', disabled: !entries.length, onclick: save }),
      h('p', { className: 'soft', textContent: 'On iPhone, choose Save to Files, then iCloud Drive. Anyone who can open the file can read your entries.' }),
      h('h2', { textContent: 'Restore' }),
      h('p', { textContent: 'Restoring adds missing days and newer versions. It never deletes a day.' }),
      h('button', { className: 'second', textContent: 'Choose a backup file', onclick: () => picker.click() }),
      picker, plan, note,
      h('h2', { textContent: 'Birthday' }),
      h('p', { textContent: 'Puts a cake behind this day in the calendar every year. The date is kept only on this device and in your backups.' }),
      birthdayPicker()),
  ];
}

function birthdayPicker() {
  const [m, d] = (store.birthday() ?? '-').split('-');
  const two = (n) => String(n).padStart(2, '0');
  const month = h('select', { id: 'birthday-month', 'aria-label': 'Birthday month' }, h('option', { value: '', textContent: 'No birthday' }),
    ...Array.from({ length: 12 }, (_, i) => h('option', { value: two(i + 1), textContent: new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }) })));
  const day = h('select', { id: 'birthday-day', 'aria-label': 'Birthday day' });
  const fill = (keep) => {
    const max = month.value ? L.daysIn(Number(month.value)) : 0;
    day.hidden = !max;
    day.replaceChildren(...Array.from({ length: max }, (_, i) => h('option', { value: two(i + 1), textContent: i + 1 })));
    if (max) day.value = two(Math.min(max, Number(keep) || 1));
  };
  const save = () => store.setBirthday(month.value && `${month.value}-${day.value}`);
  month.value = m;
  fill(d);
  month.addEventListener('change', () => { fill(day.value); save(); });
  day.addEventListener('change', save);
  return h('div', { className: 'row' }, month, day);
}

/* ---------- getting around ---------- */
const views = { day: dayView, back: backView, search: searchView, backup: backupView };
const monthOf = (key) => ({ name: 'back', year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) - 1 });

function go(next) {
  flush();
  document.body.classList.remove('writing');
  current = next;
  view.replaceChildren(...views[next.name](next).filter(Boolean));
  const tab = next.name === 'day' ? (next.date === L.dayKey() ? 'day' : 'back') : next.name === 'backup' ? 'back' : next.name;
  for (const b of $('tabs').children) b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  scrollTo(0, 0);
}

$('tabs').addEventListener('click', (e) => {
  const name = e.target.dataset.go;
  if (name === 'day') go({ name, date: L.dayKey() });
  // From a past day, Look back returns to that day's month.
  if (name === 'back') go(monthOf(current.name === 'day' ? current.date : L.dayKey()));
  if (name === 'search') { go({ name }); if (!query) $('search').focus(); }
});

let hiddenAt = 0, openedOn = L.dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); flush(); return; }
  // After midnight, open a fresh page, but not if you only stepped away for a moment mid-entry.
  if (openedOn !== L.dayKey() && Date.now() - hiddenAt > AWAY_MS) { openedOn = L.dayKey(); go({ name: 'day', date: openedOn }); }
});
addEventListener('pagehide', flush);

// iPhone gives Safari and the Home Screen app separate storage, so writing in Safari would
// leave entries behind. Ask for the Home Screen first.
function installView() {
  const art = sun(L.GOAL, true);
  art.classList.add('hero');
  return [art, h('div', { className: 'stack' },
    h('h1', { textContent: 'Add Journal to your Home Screen' }),
    h('p', { textContent: 'Your entries are kept inside the Home Screen app, so start there.' }),
    h('ol', {}, h('li', { textContent: 'Open this page in Safari and tap the Share button. It may be inside the ••• menu.' }), h('li', { textContent: 'Choose Add to Home Screen. Scroll down if you do not see it.' }), h('li', { textContent: 'If there is an Open as Web App switch, keep it on. Then tap Add.' }), h('li', { textContent: 'Open Journal from your Home Screen.' })))];
}

const iPhone = /iPhone|iPod/.test(navigator.userAgent);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
navigator.serviceWorker?.register('sw.js').catch(() => {});
if (iPhone && !installed) view.replaceChildren(...installView());
else {
  try {
    await store.open();
    $('tabs').hidden = false;
    go(current);
    navigator.storage?.persist?.().catch(() => {});
  } catch {
    view.replaceChildren(h('div', { className: 'stack' }, h('header', {}, h('h1', { textContent: 'Your journal could not open' })), h('p', { textContent: 'Close the app and open it again. Do not delete it from your Home Screen, because that would erase your entries.' })));
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lib.js';
const e = (date, text, updatedAt = 1) => ({ date, text, updatedAt });

test('counts words', () => {
  assert.equal(L.countWords(''), 0);
  assert.equal(L.countWords("  I didn’t go — well-known\nplace, 3 times. "), 7);
  assert.equal(L.countWords(Array(100).fill('day').join(' ')), 100);
  const ja = L.countWords('今日は友達と公園に行きました。');
  assert.ok(ja > 4 && ja < 14, String(ja));
});
test('days follow the local calendar', () => {
  assert.equal(L.dayKey(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(L.isDayKey('2027-02-30'), false);
  const jan = L.monthCells(2027, 0); // 1 Jan 2027 is a Friday
  assert.equal(jan.indexOf('2027-01-01'), 5);
  assert.equal(jan.length, 36);
});
test('on this day finds earlier years only', () => {
  const r = L.onThisDay([e('2025-01-01', 'a'), e('2026-01-01', 'b'), e('2027-01-01', 'c'), e('2026-01-02', 'd')], '2027-01-01');
  assert.deepEqual(r.map((x) => x.text), ['b', 'a']);
});
test('search ignores case, accents and curly quotes, and needs every word', () => {
  const list = [e('2027-01-01', 'Met José at the CAFÉ. It didn’t rain.'), e('2027-01-02', 'Cafe alone')];
  assert.equal(L.search(list, 'cafe').length, 2);
  assert.equal(L.search(list, 'cafe')[0].entry.date, '2027-01-02');
  assert.equal(L.search(list, "jose didn't").length, 1);
  assert.deepEqual(L.search(list, 'jose café')[0].parts.filter((p) => p.hit).map((p) => p.text), ['José', 'CAFÉ']);
  assert.equal(L.search(list, '  ').length, 0);
  const deep = 'word '.repeat(200) + 'İstanbul 東京 trip ' + 'word '.repeat(200);
  assert.ok(L.search([e('2027-01-03', deep)], '東京')[0].parts.some((p) => p.hit && p.text === '東京'));
});
test('backup round trip, and bad files are refused', () => {
  const list = [e('2027-01-02', 'two'), e('2027-01-01', 'one "quoted"\n🙂')];
  assert.deepEqual(L.readBackup(L.makeBackup(list)), [list[1], list[0]]);
  assert.throws(() => L.readBackup('hello'), /not a journal backup/);
  assert.throws(() => L.readBackup('{"app":"journal","version":1,"entries":[{"date":"2027-02-30","text":"x","updatedAt":1}]}'), /damaged/);
});
test('restore keeps the newest version and never deletes', () => {
  const p = L.planRestore([e('2027-01-01', 'new', 9), e('2027-01-02', 'old', 1), e('2027-01-03', 'mine')], [e('2027-01-01', 'stale', 2), e('2027-01-02', 'newer', 5), e('2027-01-04', 'add')]);
  assert.deepEqual([p.added.map((x) => x.date), p.updated.map((x) => x.date), p.kept], [['2027-01-04'], ['2027-01-02'], 1]);
});
test('birthday travels in a backup, and older backups still work', () => {
  assert.equal(L.isYearDay('02-29'), true);
  assert.equal(L.isYearDay('04-31'), false);
  assert.equal(L.daysIn(4), 30);
  assert.equal(L.readBirthday(L.makeBackup([], new Date(), '04-05')), '04-05');
  assert.equal(L.readBirthday(L.makeBackup([])), null);
  assert.equal(L.readBirthday('{"birthday":"04-31"}'), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calc.js';
import { fromV1, normalize, readPlan, merge, empty, parseBackup } from '../js/store.js';
import { DEFAULT_PLAN } from '../js/plan.js';
import { LIB, info, GROUPS } from '../js/exercises.js';

const S = (date, sid, items, o = {}) => ({ id: date + sid, sid, name: sid, date, items, note: '', ...o });
const K = (name, ...sets) => ({ name, kind: 'kraft', reps: '5', sets: sets.map(([w, r, t]) => ({ w, r, ...(t ? { t } : {}) })) });
const CA = (name, sec, m) => ({ name, kind: 'cardio', sec, m });

test('Zahlen und Zeiten', () => {
  assert.equal(c.num('82,5'), 82.5); assert.equal(c.num(''), null); assert.equal(c.num('8-10'), null); assert.equal(c.num('0'), 0);
  assert.equal(c.parseTime('19:45'), 1185); assert.equal(c.parseTime('1:02:03'), 3723); assert.equal(c.parseTime('12'), 720); assert.equal(c.parseTime('1:75'), null); assert.equal(c.parseTime('abc'), null);
  assert.equal(c.fmtTime(1199.6), '20:00'); assert.equal(c.fmtTime(3723), '1:02:03'); assert.equal(c.fmtTime(59.7), '1:00');
});
test('Woche beginnt montags, auch über Neujahr und Zeitumstellung', () => {
  assert.equal(c.weekStart('2026-12-30'), '2026-12-28'); assert.equal(c.weekStart('2027-01-03'), '2026-12-28'); assert.equal(c.weekStart('2027-01-04'), '2027-01-04');
  assert.equal(c.addDays('2027-03-27', 2), '2027-03-29'); assert.equal(c.daysBetween('2027-03-27', '2027-03-29'), 2);
});
test('Geschätztes Maximum', () => { assert.equal(c.e1rm(100, 1), 100); assert.equal(Math.round(c.e1rm(80, 5)), 93); assert.equal(c.e1rm(40, 20), null); assert.equal(c.e1rm(0, 5), null); });
test('Vorschlag', () => {
  const l = [S('2026-12-20', 'unten', [K('Kniebeuge', [60, 5, 'w'], [80, 5], [80, 5], [80, 5])])];
  assert.equal(c.suggest(l, 'Kniebeuge', '5', '2026-12-23').w, 85);
  assert.equal(c.suggest(l, 'Kniebeuge', '5', '2026-12-23', { soft: true }).w, 80);
  assert.equal(c.suggest(l, 'Kniebeuge', '5', '2027-01-20').w, 70);
  assert.equal(c.suggest([S('2026-12-20', 'x', [K('Bankdrücken', [60, 5], [60, 4])])], 'Bankdrücken', '5', '2026-12-23').w, 60);
  const st = ['2026-12-10', '2026-12-13', '2026-12-16'].map(d => S(d, 'x', [K('Bankdrücken', [80, 4], [80, 3])]));
  assert.equal(c.suggest(st, 'Bankdrücken', '5', '2026-12-19').w, 72.5);
  assert.equal(c.suggest([], 'Neu', '5', '2026-12-19').w, null);
  assert.match(c.suggest([S('2026-12-20', 'x', [K('Klimmzüge', [null, 9])])], 'Klimmzüge', 'max', '2026-12-23').text, /9 Wdh/);
});
test('Rekorde', () => {
  const old = [S('2026-12-01', 'x', [K('Kniebeuge', [80, 5]), K('Klimmzüge', [null, 8]), CA('SkiErg', 120, 500)])];
  const r = c.records(old, S('2026-12-05', 'x', [K('Kniebeuge', [82.5, 5]), K('Klimmzüge', [null, 9]), CA('SkiErg', 115, 500), K('Neu', [50, 5])]));
  assert.deepEqual(r.map(x => x.name), ['Kniebeuge', 'Klimmzüge', 'SkiErg']);
  assert.equal(c.records(old, S('2026-12-05', 'x', [K('Kniebeuge', [80, 5]), K('Kniebeuge', [100, 5, 'w'])])).length, 0, 'gleich ist kein Rekord, Aufwärmen zählt nicht');
});
test('Höhenmeter und Wochen', () => {
  const l = [S('2026-12-28', 'x', [K('Kniebeuge', [80, 5], [80, 5]), CA('Rudern', 600, 2000)], { rpe: 8, min: 60 })];
  assert.equal(c.sessionParts(l[0]).hm, 110); assert.equal(c.sessionParts(l[0]).vol, 800);
  const w = c.weeks(l, '2026-12-30', 4); assert.equal(w.length, 4); assert.equal(w[3].hm, 110); assert.equal(w[3].load, 480); assert.equal(w[2].hm, 0);
  const k = c.climb(Array(200).fill(l[0])); assert.equal(k.hm, 22000); assert.equal(k.round, 2); assert.equal(k.alt, 4302); assert.equal(k.prev[0], 'Großglockner');
});
test('Serie', () => {
  const l = ['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-28'].map(d => S(d, 'x', []));
  assert.equal(c.streak(l, '2026-12-30'), 2); assert.equal(c.streak(l, '2027-01-06'), 0);
});
test('Muskelgruppen und Übungsliste', () => {
  const m = c.muscles([S('2026-12-29', 'x', [K('Bankdrücken', [60, 5], [60, 5])])], '2026-12-30'); assert.equal(m.Brust, 2); assert.equal(m.Arme, 1);
  const names = LIB.map(e => e.name.toLowerCase()); assert.equal(new Set(names).size, names.length, 'doppelte Namen');
  LIB.forEach(e => [...e.main, ...e.side].forEach(g => assert.ok(GROUPS.includes(g), e.name)));
  DEFAULT_PLAN.sessions.forEach(s => s.blocks.forEach(b => b.options.forEach(o => { const f = LIB.find(e => e.name === o.name); assert.ok(f, 'fehlt in der Liste: ' + o.name); assert.equal(f.kind, o.kind, o.name); })));
});
test('Schienbein-Sperre', () => {
  assert.equal(c.allowed('Laufen', 'gesperrt'), false); assert.equal(c.allowed('Geh-Lauf-Wechsel', 'gesperrt'), false); assert.equal(c.allowed('Geh-Lauf-Wechsel', 'aufbau'), true); assert.equal(c.allowed('Box Jumps', 'aufbau'), false); assert.equal(c.allowed('Box Jumps', 'frei'), true); assert.equal(c.allowed('SkiErg', 'gesperrt'), true);
});
test('Ausdauer', () => {
  assert.equal(Math.round(c.c2watts(120, 500)), 203); assert.match(c.paceText(120, 500, 'row'), /^2:00 \/500 m · 203 W/); assert.equal(c.paceText(1200, 5000, 'run'), '4:00 /km');
  const p = c.predict5k([S('2026-12-20', 'x', [CA('Laufen', 720, 3000)])], [], '2026-12-30'); assert.ok(p.v > 1200 && p.v < 1260);
  assert.equal(c.predict5k([S('2026-12-20', 'x', [CA('Laufen Intervalle', 720, 3000)])], [], '2026-12-30'), null);
});
test('Tagesform und Empfehlung', () => {
  const log = [S('2026-12-29', 'oben', [], { rpe: 7 }), S('2026-12-27', 'unten', []), S('2026-12-20', 'engine', []), S('2026-12-28', 'frei', [])];
  assert.equal(c.readiness({ whoop: { rec: 80 }, log, today: '2026-12-30' }).lvl, 2); assert.equal(c.readiness({ whoop: { rec: 20 }, log, today: '2026-12-30' }).lvl, 0);
  assert.equal(c.readiness({ whoop: null, feel: 'Bock', log: [], today: '2026-12-30' }).lvl, 2); assert.equal(c.readiness({ log: [], today: '2026-12-30' }).known, false);
  assert.equal(c.recommend(DEFAULT_PLAN, log, '2026-12-30').id, 'engine'); assert.equal(c.recommend(DEFAULT_PLAN, [], '2026-12-30').id, 'unten'); assert.equal(c.recommend(DEFAULT_PLAN, ['unten', 'oben', 'engine'].map((sid, i) => ({ sid, date: '2026-12-2' + (5 + i), items: [] })), '2026-12-30').id, 'unten');
});
test('Alte App-Daten werden vollständig übernommen', () => {
  const v1 = { plan: { version: 1, sessions: [] }, log: [{ sid: 'unten', name: 'Beine', date: '2026-12-10', feel: 'Bock', note: 'gut', items: [{ name: 'Kniebeuge', kind: 'kraft', reps: '5', sets: [{ w: '82,5', r: '5' }, { w: '80', r: '5+2' }] }, { name: 'SkiErg', kind: 'cardio', min: '12', dist: '2500', note: '120 W' }] }], cur: null, goals: [{ t: '5 km unter 20:00', d: false }] };
  const s = normalize(fromV1(v1)); assert.equal(s.log.length, 1); assert.deepEqual(s.log[0].items[0].sets, [{ w: 82.5, r: 5 }]); assert.match(s.log[0].note, /5\+2/); assert.equal(s.log[0].items[1].sec, 720); assert.equal(s.log[0].items[1].m, 2500); assert.equal(s.goals[0].test, 'run5k');
  assert.equal(parseBackup(JSON.stringify(v1)).log.length, 1);
});
test('Plan einlesen und Sicherung zusammenführen', () => {
  assert.equal(readPlan('kein plan'), null); assert.equal(readPlan('{"sessions":[]}'), null);
  const p = readPlan('Hier dein Plan:\n```json\n{"note":"x","sessions":[{"id":"a","name":"A","blocks":[{"title":"T","options":[{"name":"Kniebeuge","sets":"4","reps":5}]}]}]}\n```'); assert.equal(p.sessions[0].blocks[0].options[0].sets, 4); assert.equal(p.sessions[0].blocks[0].options[0].kind, 'kraft');
  const a = empty(), b = empty(); a.log = [S('2026-12-01', 'x', [])]; b.log = [S('2026-12-01', 'x', []), S('2026-12-05', 'y', [])]; assert.equal(merge(a, b).log.length, 2); assert.equal(merge(a, b).log[1].date, '2026-12-05');
});

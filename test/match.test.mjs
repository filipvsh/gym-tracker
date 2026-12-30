import test from 'node:test'; import assert from 'node:assert/strict'; import { pending, take } from '../js/match.js';
let k = 0; const uid = () => 'n' + ++k, D = '2026-12-20';
const run = (o = {}) => ({ id: 'g1', sport: 'run', date: D, start: '2026-12-20T09:00:00Z', sec: 1500, m: 5000, hr: 165, ...o });
const kraft = () => ({ id: 'k', name: 'Oberkörper', date: D, items: [{ name: 'Bankdrücken', kind: 'kraft', sets: [{ w: 80, r: 5 }] }] }), lauf = (o = {}) => ({ id: 'l', name: 'Engine', date: D, items: [{ name: 'Laufen', kind: 'cardio', sec: 1500, m: 5000, hr: null, ...o }] });
test('Zweite Session des Tages wird gefunden, auch mit Puls', () => {
  for (const hr of [null, 160]) { const log = [kraft(), lauf({ hr })], p = pending([run()], log); assert.equal(p[0].do, 'dazu'); assert.equal(p[0].lid, 'l'); take(p, log, [], uid); assert.equal(log.length, 2); assert.equal(log[1].items.length, 1); assert.equal(log[1].items[0].ext, 'g1'); assert.equal(pending([run()], log).length, 0); }
});
test('Krafttraining hängt an der Session mit Sätzen', () => { const log = [lauf(), kraft()], p = pending([run({ id: 's1', sport: 'strength', sec: 3600, m: null })], log); assert.equal(p[0].lid, 'k'); assert.equal(p[0].do, 'dazu'); take(p, log, [], uid); assert.equal(log.find(l => l.id === 'k').min, 60); });
test('FIT und TCX desselben Laufs zählen einmal und ergänzen sich', () => { const p = pending([run({ id: 'a', hr: null }), run({ id: 'b', sec: 1501, start: '2026-12-20T09:00:30Z' })], []); assert.equal(p.length, 1); assert.equal(p[0].hr, 165); });
test('Zwei echte Läufe am Tag bleiben zwei', () => { const log = [lauf()], p = pending([run(), run({ id: 'g2', start: '2026-12-20T17:00:00Z', sec: 900, m: 3000 })], log); take(p, log, [], uid); assert.equal(log.flatMap(l => l.items).length, 2); });
test('Überspringen merkt sich die Einheit', () => { const skip = [], p = pending([run()], []); p[0].do = 'weg'; assert.equal(take(p, [], skip, uid), 0); assert.equal(pending([run()], [], skip).length, 0); });

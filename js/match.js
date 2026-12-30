// Eingelesene Einheiten mit dem Tagebuch abgleichen, damit nichts doppelt zählt. Ohne DOM, getestet in test/match.test.mjs
import { machine } from './exercises.js';

export const NAMES = { run: 'Laufen', bike: 'Rad', row: 'Rudern', ski: 'SkiErg', swim: 'Schwimmen', strength: 'Krafttraining', hike: 'Wandern' };
const near = (a, b) => !!a && !!b && Math.abs(new Date(a) - new Date(b)) < 12e4;
const alike = (x, y, tol) => x > 0 && y > 0 && Math.abs(x - y) <= tol * Math.max(x, y);
export const known = (a, log, skip = []) => skip.includes(a.id) || log.some(l => l.ext === a.id || (a.sport === 'strength' && near(l.at, a.start)) || l.items.some(i => i.ext === a.id || near(i.at, a.start)));

// Von Hand eingetragene Ausdauer, die dieselbe Einheit sein muss: gleiches Gerät, ähnliche Zeit oder Strecke, oder noch ohne Puls.
function twin(l, a) {
  const c = l.items.filter(i => i.kind === 'cardio' && !i.ext && machine(i.name) === a.sport);
  return c.find(i => alike(i.sec, a.sec, 0.15) || alike(i.m, a.m, 0.1)) || c.find(i => !i.hr) || null;
}
function target(a, log) {
  const day = log.filter(l => l.date === a.date); if (!day.length) return null;
  if (a.sport === 'strength') { const l = day.find(x => !x.ext && x.items.some(i => i.sets)); return l ? { l, sure: true } : { l: day[0], sure: false }; }
  const l = day.find(x => twin(x, a)); return l ? { l, sure: true } : { l: day[0], sure: false };
}
// Dieselbe Einheit aus zwei Dateien (FIT und TCX) nur einmal, mit den meisten Werten.
function unique(list) {
  const out = []; list.forEach(a => { const i = out.findIndex(b => b.id === a.id || (b.sport === a.sport && near(b.start, a.start))); if (i < 0) out.push({ ...a }); else for (const k of ['m', 'hr', 'hrMax', 'name']) out[i][k] ??= a[k]; }); return out;
}
export function pending(list, log, skip) {
  return unique(list.filter(a => a && a.date && a.sec > 60 && !known(a, log, skip))).map(a => { const t = target(a, log); return { ...a, same: t?.l.name || null, lid: t?.l.id || null, do: t?.sure ? 'dazu' : 'neu' }; }).sort((x, y) => x.date < y.date ? 1 : -1);
}
// Übernimmt die Auswahl in log und skip und meldet, wie viele Einheiten dazugekommen sind.
export function take(list, log, skip, uid) {
  let n = 0; const r = x => x == null ? null : Math.round(x);
  list.forEach(a => {
    if (a.do === 'weg') { skip.push(a.id); return; }
    const name = NAMES[a.sport] || 'Training', item = { name, kind: 'cardio', reps: '', sec: r(a.sec), m: r(a.m) || null, hr: r(a.hr), note: a.name && a.name !== name ? a.name : '', ext: a.id, at: a.start || null }, l = a.do === 'dazu' ? log.find(x => x.id === a.lid) : null; n++;
    if (l && a.sport === 'strength') { l.hr = r(a.hr); l.hrMax = r(a.hrMax); l.min ||= Math.round(a.sec / 60); l.ext = a.id; l.at = a.start || null; return; }
    if (l) { const it = twin(l, a); if (it) { it.sec ||= item.sec; it.m ||= item.m; it.hr ||= item.hr; it.ext = a.id; it.at = item.at; } else l.items.push(item); return; }
    log.push({ id: uid(), sid: a.sport === 'strength' ? 'frei' : 'engine', name: a.name || name, date: a.date, min: Math.round(a.sec / 60), rpe: null, feel: null, items: [item], note: '' });
  });
  log.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0); return n;
}

// Text für Claude: letzte Wochen, Ziele, Tests, Schienbein. WHOOP-Werte bleiben draußen.
import { TESTS } from './plan.js';
import { info, machine } from './exercises.js';
import * as C from './calc.js';
const RPE = { 3: 'locker', 5: 'normal', 7: 'hart', 9: 'sehr hart', 10: 'alles gegeben' };
export function coachText(S, today, days = 28) {
  const from = C.addDays(today, -days), log = S.log.filter(l => l.date > from), out = [];
  const w = C.weeks(S.log, today, 6), c = C.climb(S.log), pain = [...S.shin].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 7), pre = C.predict5k(S.log, S.tests, today), kg = [...S.body].sort((a, b) => a.date < b.date ? 1 : -1)[0];
  out.push(`GYM-LOG, Stand ${today}`, `Schienbein: ${{ gesperrt: 'schonen, kein Laufen und Springen', aufbau: 'Aufbau, Geh-Lauf erlaubt', frei: 'frei' }[S.shinMode]}${pain.length ? `. Schmerz zuletzt: ${pain.map(p => `${C.fmtDate(p.date)} ${p.p}/10`).join(', ')}` : ''}`);
  if (kg) out.push(`Körpergewicht: ${C.fmtNum(kg.kg)} kg (${C.fmtDate(kg.date)})`);
  out.push(`Wochen (Sessions / harte Sätze / Min Ausdauer): ${w.map(x => `ab ${C.fmtDate(x.week)} ${x.count}/${x.sets}/${Math.round(x.min)}`).join(', ')}`, `Gesamt: ${S.log.length} Sessions, ${C.fmtNum(c.hm, 0)} Höhenmeter`);
  if (pre) out.push(`5 km hochgerechnet: ${C.fmtTime(pre.v)}`);
  out.push('', 'ZIELE', ...S.goals.map(g => `${g.d ? '[x]' : '[ ]'} ${g.t}`));
  const ts = TESTS.map(t => [t, C.bestTest(t, C.testSeries(t, S.tests, S.log))]).filter(x => x[1]);
  if (ts.length) out.push('', 'TESTS', ...ts.map(([t, b]) => `${t.name}: ${C.fmtTest(t, b.v)} (${C.fmtDate(b.date)})${S.targets[t.id] ? `, Ziel ${C.fmtTest(t, S.targets[t.id])}` : ''}`));
  out.push('', `SESSIONS DER LETZTEN ${days} TAGE`);
  if (!log.length) out.push('keine');
  log.forEach(l => {
    out.push(`${l.date} ${l.name}${l.min ? `, ${Math.round(l.min)} min` : ''}${l.rpe ? `, ${RPE[l.rpe] || l.rpe}` : ''}${l.feel ? `, Gefühl ${l.feel}` : ''}`);
    l.items.forEach(it => { const inf = info(it.name, S.custom); out.push('- ' + it.name + ': ' + (it.kind === 'cardio' ? [[it.m ? C.fmtNum(it.m, 0) + ' m' : '', it.sec ? C.fmtTime(it.sec) : ''].filter(Boolean).join(' in '), C.paceText(it.sec, it.m, machine(it.name)), it.hr ? 'Puls ' + it.hr : '', it.note || ''].filter(Boolean).join(', ') : C.working(it).map(s => C.setText(s, inf)).join(', '))); });
    if (l.note) out.push('  Notiz: ' + l.note.replace(/\n/g, ' / '));
  });
  out.push('', 'AKTUELLER PLAN', S.plan.sessions.map(s => `${s.id}: ${s.name}`).join(', '), '',
    'Bitte schau dir das an, sag mir kurz, was gut läuft und was du ändern würdest, und schick mir einen neuen Plan als JSON in genau diesem Format. Ich will pro Block mehrere Übungen zur Auswahl haben:',
    '{"version":3,"note":"ein Satz zum Plan","sessions":[{"id":"unten","name":"…","desc":"…","blocks":[{"title":"…","hint":"…","options":[{"name":"Kniebeuge","sets":3,"reps":"5","kind":"kraft"},{"name":"SkiErg","reps":"6× 1 min hart / 1 min locker","kind":"cardio"}]}]}]}',
    'kind ist kraft, explosiv oder cardio. Behalte die ids unten, oben, engine und frei, wenn die Session bleibt.');
  return out.join('\n');
}

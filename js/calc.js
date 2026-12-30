// Reine Rechenfunktionen ohne DOM, getestet in test/calc.test.mjs
import { info, machine, GROUPS } from './exercises.js';

export const pad = n => String(n).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parseIso = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 864e5);
export const weekStart = s => { const d = parseIso(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };

// Deutsche Eingaben: „82,5“ -> 82.5, leer -> null
export const num = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return null;
  const n = parseFloat(s); return Number.isFinite(n) ? n : null;
};
// „19:45“ -> 1185, „1:02:03“ -> 3723, „12“ -> 720 (Minuten) außer bare='s'
export const parseTime = (v, bare = 'min') => {
  const s = String(v ?? '').trim().replace(',', '.'); if (!s) return null;
  if (s.includes(':')) {
    const p = s.split(':'); if (p.length > 3 || p.some(x => !/^\d+(\.\d+)?$/.test(x))) return null;
    if (p.slice(1).some(x => +x >= 60)) return null;
    return p.reduce((a, x) => a * 60 + +x, 0);
  }
  const n = num(s); return n == null || n < 0 ? null : bare === 'min' ? n * 60 : n;
};
// Getippte Zeiten: „21.30“ und „21,30“ meinen 21:30. Bei kurzen Tests ist eine nackte Zahl ab 5 in Sekunden gemeint.
export const readTime = (v, short) => { const s = String(v ?? '').trim().replace(/^(\d{1,3})[.,](\d{2})$/, '$1:$2'); return parseTime(s, short && !/^[1-4]$/.test(s) ? 's' : 'min'); };
// „2.000“ im Meter-Feld sind zweitausend Meter.
export const readMeters = v => { const s = String(v ?? '').trim(); return num(/^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, '') : s); };
// „6× 1 min hart / 1 min locker“ -> Vorgabe für die Intervall-Uhr. Strecken wie „8× 500 m“ haben keine Zeiten, dann null.
export const parseIv = s => { const m = String(s || '').match(/(\d+)\s*×\s*(\d+)\s*(min|s)\b[^/]*\/\s*(\d+)\s*(min|s)\b/); return m ? { n: +m[1], work: m[2] * (m[3] === 'min' ? 60 : 1), rest: m[4] * (m[5] === 'min' ? 60 : 1) } : null; };
export const fmtTime = sec => {
  if (sec == null || !Number.isFinite(sec)) return '–';
  let s = Math.round(sec); const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60);
  return (h ? h + ':' + pad(m) : m) + ':' + pad(s - m * 60);
};
export const fmtNum = (n, d = 1) => n == null ? '–' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: d });
export const fmtDate = s => { const [, m, d] = s.split('-'); return +d + '.' + +m + '.'; };

export const working = it => (it.sets || []).filter(s => s.t !== 'w' && s.r != null && s.r > 0);

// Geschätztes Maximum (Epley). Über 12 Wiederholungen wird die Schätzung unbrauchbar, dann null.
export const e1rm = (w, r) => w > 0 && r > 0 && r <= 12 ? (r === 1 ? w : w * (1 + r / 30)) : null;

// Leistung einer Übung an einem Tag: {v, mode}. mode: kg = geschätztes Maximum, last = Zusatzlast, wdh = Wiederholungen
export function setScore(s, inf) {
  if (inf.u !== 'Wdh') return s.w > 0 ? { v: s.w, mode: 'last' } : { v: s.r, mode: inf.u };
  if (s.w > 0) { const e = e1rm(s.w, s.r); return e ? { v: e, mode: 'kg' } : null; }
  return inf.bw ? { v: s.r, mode: 'wdh' } : null;
}
export function bestOf(it, inf) {
  const by = {};
  working(it).forEach(s => { const x = setScore(s, inf); if (x && (!by[x.mode] || x.v > by[x.mode].v)) by[x.mode] = { ...x, s }; });
  return by;
}
const MODE_ORDER = ['kg', 'last', 'm', 'Sek', 'wdh'];
export function history(log, name, custom) {
  const inf = info(name, custom), out = [];
  log.forEach((l, i) => l.items.forEach(it => { if (it.name === name && it.sets) { const b = bestOf(it, inf); if (Object.keys(b).length) out.push({ date: l.date, i, by: b, sets: working(it) }); } }));
  out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i);
  const mode = MODE_ORDER.find(m => out.filter(o => o.by[m]).length >= Math.max(1, out.length / 2)) || MODE_ORDER.find(m => out.some(o => o.by[m]));
  return { mode, points: mode ? out.filter(o => o.by[mode]).map(o => ({ date: o.date, v: o.by[mode].v, s: o.by[mode].s })) : [], all: out };
}
export function lastOf(log, name, before) {
  let r = null;
  log.forEach(l => { if (before && l.date > before) return; l.items.forEach(it => { if (it.name === name && (!r || l.date >= r.date)) r = { date: l.date, it }; }); });
  return r;
}

export const repRange = t => {
  const m = String(t ?? '').match(/(\d+)(?:\s*[-–]\s*(\d+))?/); if (!m) return null;
  const lo = +m[1]; return { lo, hi: m[2] ? +m[2] : lo };
};
const round = (x, st) => Math.round(x / st) * st;

// Vorschlag fürs nächste Mal. Bewusst einfach, Filip entscheidet.
export function suggest(log, name, target, today, { soft = false, custom } = {}) {
  const inf = info(name, custom), l = lastOf(log, name, today);
  if (!l || !l.it.sets) return { w: null, text: 'Erstes Mal. Taste dich ran.', last: null };
  const ws = working(l.it); if (!ws.length) return { w: null, text: 'Erstes Mal. Taste dich ran.', last: null };
  const w = Math.max(...ws.map(s => s.w || 0)) || null, top = ws.filter(s => (s.w || 0) === (w || 0)), rr = repRange(target), gap = daysBetween(l.date, today);
  const base = { w, last: l };
  if (gap > 21 && w) return { ...base, w: Math.max(inf.step, round(w * 0.9, inf.step)), text: `${Math.floor(gap / 7)} Wochen her. Steig etwas leichter ein.` };
  if (soft) return { ...base, text: 'Heute reicht das gleiche Gewicht, sauber bewegt.' };
  if (!w) { const mx = Math.max(...ws.map(s => s.r)); return { ...base, text: rr && ws.every(s => s.r >= rr.hi) && inf.u === 'Wdh' ? `${mx} Wdh waren locker drin. Nimm Zusatzgewicht oder hol mehr.` : `Bestes letztes Mal: ${mx} ${inf.u}. Hol eins mehr.` }; }
  if (rr && inf.u === 'Wdh') {
    if (top.length >= Math.min(2, ws.length) && ws.every(s => s.r >= rr.hi)) return { ...base, w: w + inf.step, up: true, text: `Alles geschafft. Heute ${fmtNum(w + inf.step, 2)} kg.` };
    const h = log.filter(x => x.date <= today).flatMap(x => x.items.filter(it => it.name === name && it.sets).map(it => ({ date: x.date, it }))).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 3);
    const stuck = h.length === 3 && h.every(x => { const y = working(x.it); return y.length && Math.max(...y.map(s => s.w || 0)) === w && y.some(s => s.r < rr.lo); });
    if (stuck) return { ...base, w: Math.max(inf.step, round(w * 0.9, inf.step)), text: 'Dreimal hängen geblieben. Geh 10 % runter und hol dir Schwung, oder tausch die Übung.' };
  }
  return { ...base, text: `Bleib bei ${fmtNum(w, 2)} kg und hol eine Wiederholung mehr.` };
}

// Höhenmeter: Spielerei für die Langzeit-Motivation, keine Physik. 1 Satz = 15 Hm, 1 Minute Ausdauer = 8 Hm.
// So bringen eine Stunde Kraft (15 Sätze) und eine halbe Stunde Ausdauer etwa gleich viel. Eingelesenes Krafttraining ohne Sätze: 4 Hm je Minute.
export const HM_SET = 15, HM_MIN = 8;
export function sessionParts(l) {
  const p = { kraft: 0, explosiv: 0, cardio: 0, sets: 0, min: 0, vol: 0 };
  l.items.forEach(it => {
    if (it.kind === 'cardio') { const m = (it.sec || 0) / 60; if (it.name === 'Krafttraining') { p.kraft += m * 4; return; } p.min += m; p.cardio += m * HM_MIN; return; }
    const ws = working(it); p.sets += ws.length; p[it.kind === 'explosiv' ? 'explosiv' : 'kraft'] += ws.length * HM_SET;
    if (info(it.name).u === 'Wdh') ws.forEach(s => { p.vol += (s.w || 0) * s.r; });
  });
  p.hm = Math.round(p.kraft + p.explosiv + p.cardio); return p;
}
export const PEAKS = [['Drachenfels', 321], ['Kahler Asten', 842], ['Brocken', 1141], ['Feldberg', 1493], ['Watzmann', 2713], ['Zugspitze', 2962], ['Großglockner', 3798], ['Matterhorn', 4478], ['Mont Blanc', 4806], ['Kilimandscharo', 5895], ['Aconcagua', 6961], ['Mount Everest', 8849]];
export function climb(log) {
  const hm = log.reduce((a, l) => a + sessionParts(l).hm, 0), top = 8849, round = Math.floor(hm / top), alt = hm - round * top;
  const next = PEAKS.find(p => p[1] > alt), prev = [...PEAKS].reverse().find(p => p[1] <= alt) || null;
  return { hm, alt, round, next, prev };
}

export function weeks(log, today, n = 12) {
  const end = weekStart(today), out = [];
  for (let i = n - 1; i >= 0; i--) out.push({ week: addDays(end, -7 * i), kraft: 0, explosiv: 0, cardio: 0, sets: 0, min: 0, vol: 0, count: 0, hm: 0, load: 0 });
  const by = Object.fromEntries(out.map(w => [w.week, w]));
  log.forEach(l => { const w = by[weekStart(l.date)]; if (!w) return; const p = sessionParts(l); for (const k of ['kraft', 'explosiv', 'cardio', 'sets', 'min', 'vol', 'hm']) w[k] += p[k]; w.count++; if (l.rpe && l.min) w.load += l.rpe * l.min; });
  return out;
}
// Wochen in Folge mit mindestens zwei Sessions; die laufende Woche bricht die Serie nicht.
export function streak(log, today, min = 2) {
  const c = {}; log.forEach(l => { const w = weekStart(l.date); c[w] = (c[w] || 0) + 1; });
  let w = weekStart(today), n = 0; if ((c[w] || 0) >= min) n++; w = addDays(w, -7);
  while ((c[w] || 0) >= min) { n++; w = addDays(w, -7); } return n;
}
export function muscles(log, today, days = 7, custom) {
  const o = Object.fromEntries(GROUPS.map(g => [g, 0])), from = addDays(today, -days + 1);
  log.forEach(l => { if (l.date < from || l.date > today) return; l.items.forEach(it => { if (!it.sets) return; const n = working(it).length, f = info(it.name, custom); f.main.forEach(g => { o[g] += n; }); f.side.forEach(g => { o[g] += n / 2; }); }); });
  return o;
}

// Rekorde einer Session gegen alles davor.
export function records(log, session, custom) {
  const out = [];
  session.items.forEach(it => {
    if (it.kind === 'cardio') {
      const mc = machine(it.name); if (!it.sec || !it.m || it.m < 100 || mc === 'other' || mc === 'walkrun') return;
      const same = log.flatMap(l => l.items).filter(x => x.kind === 'cardio' && x.sec && x.m && machine(x.name) === mc && Math.abs(x.m - it.m) <= it.m * 0.02);
      if (same.length && it.sec / it.m < Math.min(...same.map(x => x.sec / x.m)) - 1e-9) out.push({ name: it.name, text: `${fmtNum(it.m, 0)} m in ${fmtTime(it.sec)}` });
      return;
    }
    const inf = info(it.name, custom), now = bestOf(it, inf), prev = {};
    log.forEach(l => l.items.forEach(x => { if (x.name !== it.name || !x.sets) return; const b = bestOf(x, inf); for (const m in b) if (!prev[m] || b[m].v > prev[m].v) prev[m] = b[m]; }));
    for (const m of MODE_ORDER) if (now[m] && prev[m] && now[m].v > prev[m].v + 1e-9) { out.push({ name: it.name, text: setText(now[m].s, inf) }); break; }
  });
  return out;
}
export const setText = (s, inf = {}) => (s.w ? fmtNum(s.w, 2) + ' kg × ' : '') + fmtNum(s.r, 1) + (inf.u === 'Sek' ? ' s' : inf.u === 'm' ? ' m' : s.w ? '' : ' Wdh');

// Concept2: Watt = 2,80 / (Sekunden je Meter)^3
export const c2watts = (sec, m) => sec > 0 && m > 0 ? 2.8 / Math.pow(sec / m, 3) : null;
export const paceText = (sec, m, mc) => {
  if (!sec || !m) return '';
  if (mc === 'row' || mc === 'ski') return fmtTime(sec / m * 500) + ' /500 m · ' + Math.round(c2watts(sec, m)) + ' W';
  if (mc === 'bike') return fmtNum(m / sec * 3.6, 1) + ' km/h';
  if (mc === 'swim') return fmtTime(sec / m * 100) + ' /100 m';
  return fmtTime(sec / m * 1000) + ' /km';
};
// Hochrechnung auf 5 km (Riegel), nur aus Läufen ab 1500 m in den letzten 90 Tagen.
export function predict5k(log, tests, today) {
  const from = addDays(today, -90), c = [];
  log.forEach(l => { if (l.date >= from) l.items.forEach(it => { if (it.kind === 'cardio' && machine(it.name) === 'run' && !/intervall/i.test(it.name) && it.sec && it.m >= 1500) c.push({ date: l.date, sec: it.sec, m: it.m }); }); });
  tests.forEach(t => { if (t.test === 'run5k' && t.date >= from) c.push({ date: t.date, sec: t.v, m: 5000 }); });
  return c.map(x => ({ ...x, v: x.sec * Math.pow(5000 / x.m, 1.06) })).sort((a, b) => a.v - b.v)[0] || null;
}

const BODY = { unten: 'Beine', oben: 'Oberkörper', engine: 'Ausdauer' };
// Tagesform aus WHOOP (falls da), Gefühl und letzter Session.
export function readiness({ whoop, feel, log, today }) {
  const rec = whoop && whoop.rec != null ? whoop.rec : null, y = log.filter(l => l.date === addDays(today, -1)), hardY = y.some(l => (l.rpe || 0) >= 9);
  let run = 0; for (let d = addDays(today, -1); log.some(l => l.date === d); d = addDays(d, -1)) run++;
  let lvl = 1; const why = [];
  if (rec != null) { if (rec >= 67) lvl = 2; else if (rec < 34) lvl = 0; why.push(`Erholung ${Math.round(rec)} %`); }
  if (feel === 'Bock') lvl = Math.min(2, lvl + 1); if (feel === 'Platt') lvl = 0; if (feel) why.push(`Gefühl: ${feel}`);
  if (hardY && lvl === 2 && feel !== 'Bock') { lvl = 1; why.push('gestern war hart'); }
  if (run >= 4) { lvl = Math.min(lvl, 1); why.push(`${run} Tage am Stück trainiert`); }
  return { lvl, why, known: rec != null || !!feel || run >= 4 || hardY, soft: lvl === 0 };
}
export function recommend(plan, log, today, r) {
  const last = {}; log.forEach(l => { if (!last[l.sid] || l.date > last[l.sid]) last[l.sid] = l.date; });
  const list = plan.sessions.map((s, i) => ({ s, i, d: last[s.id] || '', gap: last[s.id] ? daysBetween(last[s.id], today) : 999 }));
  if (r && r.lvl === 0) { const e = list.find(x => x.s.id === 'engine'); if (e && e.gap > 0) return { id: e.s.id, why: 'Du bist nicht ganz frisch. Locker ausdauernd ist heute mehr wert als schwer.' }; }
  // Freestyle ist immer deine freie Wahl und wird nie vorgeschlagen, sonst stünde es ewig oben, wenn du es nicht machst.
  const fest = list.filter(x => x.s.id !== 'frei'), x = (fest.length ? fest : list).sort((a, b) => b.gap - a.gap || a.i - b.i)[0]; if (!x) return null;
  return { id: x.s.id, why: x.gap === 999 ? 'Hast du noch nicht gemacht.' : x.gap === 0 ? 'Alle Sessions sind frisch. Such dir aus, worauf du Bock hast.' : `${BODY[x.s.id] || x.s.name}: ${x.gap === 1 ? 'gestern zuletzt' : 'zuletzt vor ' + x.gap + ' Tagen'}.` };
}
// Schienbein: gesperrt = kein Laufen/Springen, aufbau = nur Geh-Lauf, frei = alles
export const allowed = (name, mode, custom) => { const imp = info(name, custom).imp; return !imp || mode === 'frei' || (mode === 'aufbau' && imp === 'aufbau'); };

// Alle Werte zu einem Test: von Hand eingetragen plus passende Strecken aus den Sessions (ohne Intervalle).
export function testSeries(t, tests, log) {
  const out = tests.filter(x => x.test === t.id).map(x => ({ date: x.date, v: x.v, id: x.id }));
  if (t.m) log.forEach(l => l.items.forEach(it => { if (it.kind === 'cardio' && it.sec && it.m && Math.abs(it.m - t.m) <= t.m * 0.01 && machine(it.name) === t.mach && !/intervall/i.test(it.name) && !out.some(o => o.date === l.date && o.v === it.sec)) out.push({ date: l.date, v: it.sec }); }));
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
export const bestTest = (t, pts) => pts.reduce((b, p) => !b || (t.dir < 0 ? p.v < b.v : p.v > b.v) ? p : b, null);
export const fmtTest = (t, v) => v == null ? '–' : t.u === 'zeit' ? fmtTime(v) : fmtNum(v, 2) + ' ' + t.u;
export const warmup = (w, step) => [[0.4, 8], [0.6, 5], [0.8, 3]].map(([f, r]) => ({ w: Math.max(step, round(w * f, step)), r, t: 'w', done: false })).filter((s, i, a) => s.w < w && (!i || s.w > a[i - 1].w));
// Schmerz-Ampel fürs Schienbein (0 = nichts). Vorsichtig, ersetzt keinen Arzt.
export function shinState(shin, today) {
  const p = [...shin].sort((a, b) => a.date < b.date ? 1 : -1).filter(x => daysBetween(x.date, today) <= 3 && x.date <= today); if (!p.length) return null;
  const now = p[0].p, before = p[1] ? p[1].p : null;
  if (now >= 3 || (before != null && before > 0 && now > before)) return { lvl: 'rot', text: 'Heute nichts mit Aufprall. Bleibt es so, sprich mit deinem Arzt.' };
  if (now > 0) return { lvl: 'gelb', text: 'Nicht steigern. Gleiche Stufe wiederholen, bis morgens wieder 0 steht.' };
  let zero = 0; for (const x of [...shin].sort((a, b) => a.date < b.date ? 1 : -1)) { if (x.p === 0) zero++; else break; }
  return { lvl: 'gruen', text: zero > 1 ? `${zero} Einträge in Folge ohne Schmerz.` : 'Ohne Schmerz.', zero };
}
// WHOOP-Werte aus der Schnittstelle nur 30 Tage halten (Vorgabe von WHOOP), eigene CSV-Exporte bleiben.
export function pruneWhoop(w, today) {
  const from = addDays(today, -30);
  return { ...w, days: Object.fromEntries(Object.entries(w.days).filter(([d, x]) => x.src !== 'api' || d >= from)), workouts: w.workouts.filter(x => x.src !== 'api' || x.date >= from) };
}
export const whoopFor = (w, l) => w.workouts.filter(x => x.date === l.date && (x.hr || x.strain)).sort((a, b) => (b.sec || 0) - (a.sec || 0))[0] || null;

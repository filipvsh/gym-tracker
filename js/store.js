// Speicher: localStorage ist die Hauptkopie, IndexedDB spiegelt sie als zweites Netz.
import { DEFAULT_PLAN, DEFAULT_GOALS } from './plan.js';
import { num, parseTime, iso } from './calc.js';

export const KEY = 'gym.v2', OLD = 'gym.v1';
export const uid = () => (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 13);
export const empty = () => ({ v: 2, plan: structuredClone(DEFAULT_PLAN), log: [], cur: null, goals: DEFAULT_GOALS.map(g => ({ id: uid(), ...g })), tests: [], targets: { run5k: 1200 }, body: [], shin: [], shinMode: 'gesperrt', custom: [], whoop: { days: {}, workouts: [], at: null }, set: { rest: 120, sound: true }, feel: null, exp: {}, savedAt: null });

// Kennzahl des mitgelieferten Plans der ersten Version: Nur ein selbst eingefügter Plan wird übernommen.
const V1_PLAN = 2167288256, hash = t => { let h = 5381; for (const c of t) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h; };
// Einträge aus der ersten Version (Texte wie "82,5") in Zahlen wandeln. Nichts geht verloren: Unlesbares landet in der Notiz.
export function fromV1(o) {
  const s = empty();
  if (validPlan(o.plan) && hash(JSON.stringify(o.plan.sessions)) !== V1_PLAN) s.plan = fillPlan(o.plan);
  if (Array.isArray(o.goals)) s.goals = o.goals.map(g => ({ id: uid(), t: String(g.t), d: !!g.d, ...(/5\s*km/i.test(g.t) ? { test: 'run5k', target: 1200 } : {}) }));
  const conv = l => {
    const rest = [];
    const items = (l.items || []).map(it => {
      if (it.kind === 'cardio') {
        const sec = parseTime(it.min), m = num(it.dist); let note = it.note || '';
        if (it.min && sec == null) note = (it.min + ' min ' + note).trim(); if (it.dist && m == null) note = (it.dist + ' m ' + note).trim();
        return { name: it.name, kind: 'cardio', sec, m, hr: null, note, ...(it.block != null ? { block: it.block } : {}) };
      }
      const sets = (it.sets || []).map(x => { const r = num(x.r), w = num(x.w); if (x.r && r == null) rest.push(`${it.name}: ${x.w ? x.w + ' kg × ' : ''}${x.r}`); return { w: w || null, r }; });
      return { name: it.name, kind: it.kind || 'kraft', reps: it.reps, sets: l.open ? sets : sets.filter(x => x.r != null), ...(it.block != null ? { block: it.block } : {}) };
    });
    return { id: uid(), sid: l.sid, name: l.name, date: l.date, feel: l.feel || null, rpe: null, min: null, items, note: [l.note || '', ...rest].filter(Boolean).join('\n') };
  };
  s.log = (o.log || []).map(conv);
  if (o.cur) { s.cur = { ...conv({ ...o.cur, open: true }), start: null }; }
  return s;
}
// Fehlende Felder auffüllen, damit alte Sicherungen und neue Versionen zusammenpassen.
export function normalize(o) {
  const e = empty(), s = { ...e, ...o }, w = isO(o.whoop) ? o.whoop : {}, t = isO(o.set) ? o.set : {};
  s.log = objs(o.log).filter(l => DAY.test(l.date) && Array.isArray(l.items)).map(session); s.log.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  s.cur = isO(o.cur) && DAY.test(o.cur.date) && Array.isArray(o.cur.items) ? running(o.cur) : null;
  s.goals = (Array.isArray(o.goals) ? objs(o.goals) : e.goals).filter(g => g.t).map(g => ({ ...g, id: str(g.id) || uid(), t: str(g.t), d: !!g.d }));
  s.tests = objs(o.tests).filter(x => DAY.test(x.date) && num(x.v) > 0).map(x => ({ id: str(x.id) || uid(), test: str(x.test), date: x.date, v: num(x.v) }));
  s.body = objs(o.body).filter(x => DAY.test(x.date) && num(x.kg) > 0).map(x => ({ date: x.date, kg: num(x.kg) }));
  s.shin = objs(o.shin).filter(x => DAY.test(x.date) && num(x.p) != null).map(x => ({ date: x.date, p: Math.min(10, Math.max(0, Math.round(num(x.p)))) }));
  s.custom = objs(o.custom).filter(x => x.name).map(x => ({ name: str(x.name), kind: KINDS.includes(x.kind) ? x.kind : 'kraft', main: strs(x.main), side: strs(x.side), u: str(x.u) || 'Wdh', step: num(x.step) > 0 ? num(x.step) : 2.5, ...(x.imp ? { imp: str(x.imp) } : {}) }));
  s.targets = isO(o.targets) ? Object.fromEntries(Object.entries(o.targets).map(([k, v]) => [k, num(v)]).filter(([, v]) => v > 0)) : e.targets;
  s.set = { rest: num(t.rest) >= 0 && num(t.rest) <= 900 ? num(t.rest) : e.set.rest, sound: t.sound !== false }; if (t.rest == null) s.set.rest = e.set.rest;
  s.whoop = { days: Object.fromEntries(Object.entries(isO(w.days) ? w.days : {}).filter(([d, x]) => DAY.test(d) && isO(x)).map(([d, x]) => [d, plain(x)])), workouts: objs(w.workouts).filter(x => DAY.test(x.date)).map(plain), at: typeof w.at === 'string' ? w.at : null };
  s.feel = isO(o.feel) && DAY.test(o.feel.date) ? { date: o.feel.date, v: str(o.feel.v) } : null; s.exp = isO(o.exp) ? plain(o.exp) : {}; if (o.skip) s.skip = strs(o.skip);
  s.shinMode = ['gesperrt', 'aufbau', 'frei'].includes(o.shinMode) ? o.shinMode : 'gesperrt'; s.plan = validPlan(o.plan) ? fillPlan(o.plan) : e.plan;
  return s;
}
// Eine beschädigte oder fremde Datei darf die App nie lahmlegen: jedes Feld bekommt hier seinen Typ.
const DAY = /^\d{4}-\d{2}-\d{2}$/, KINDS = ['kraft', 'explosiv', 'cardio'], isO = x => !!x && typeof x === 'object' && !Array.isArray(x), objs = a => Array.isArray(a) ? a.filter(isO) : [], str = v => v == null || typeof v === 'object' ? '' : String(v), strs = a => Array.isArray(a) ? a.map(str).filter(Boolean) : [];
const TEXT = ['id', 'date', 'name', 'sport', 'src', 'start', 'end', 'at', 'backup'], plain = x => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === null ? null : typeof v === 'boolean' ? v : TEXT.includes(k) ? str(v) : num(v)]));
const opt = (x, k, f) => x[k] == null ? {} : { [k]: f(x[k]) };
function item(it) {
  const cardio = it.kind === 'cardio' || !Array.isArray(it.sets), base = { ...it, name: str(it.name) || 'Übung', kind: cardio ? 'cardio' : KINDS.includes(it.kind) ? it.kind : 'kraft', reps: str(it.reps), ...opt(it, 'block', num), ...opt(it, 't0', num), ...opt(it, 'ext', str), ...opt(it, 'at', str) };
  if (cardio) { delete base.sets; return { ...base, sec: num(it.sec), m: num(it.m), hr: num(it.hr), note: str(it.note) }; }
  return { ...base, sets: objs(it.sets).map(x => ({ ...x, w: num(x.w), r: num(x.r) })), ...opt(it, 'editSet', num) };
}
const session = l => ({ ...l, id: str(l.id) || uid(), sid: str(l.sid), name: str(l.name) || 'Training', items: objs(l.items).map(item), note: str(l.note), min: num(l.min), rpe: num(l.rpe), feel: str(l.feel) || null, ...opt(l, 'hr', num), ...opt(l, 'hrMax', num), ...opt(l, 'ext', str), ...opt(l, 'at', str) });
function running(c) {
  const s = { ...session(c), start: num(c.start), act: num(c.act) }, ok = (o, ks) => isO(o) && ks.every(k => num(o[k]) != null);
  if (!s.items[s.act]) s.act = null; if (!ok(c.rest, ['end', 'dur'])) delete s.rest; if (!ok(c.iv, ['i', 'n', 'work', 'rest', 't0']) || !s.items[c.iv.i]) delete s.iv; return s;
}
export const validPlan = p => !!p && Array.isArray(p.sessions) && p.sessions.length > 0 && p.sessions.every(s => s && s.id && s.name && Array.isArray(s.blocks) && s.blocks.every(b => b && b.title && Array.isArray(b.options) && b.options.every(o => o && typeof o.name === 'string' && o.name && ['kraft', 'explosiv', 'cardio'].includes(o.kind || 'kraft'))));
const fillPlan = p => { p.sessions.forEach(s => s.blocks.forEach(b => b.options.forEach(o => { o.kind ||= 'kraft'; o.sets = o.kind === 'cardio' ? 0 : Math.min(10, Math.max(1, +o.sets || 3)); o.reps = str(o.reps); }))); return p; };
export function readPlan(text) {
  try { const p = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); return validPlan(p) ? fillPlan(p) : null; } catch { return null; }
}
export function parseBackup(text) {
  const o = JSON.parse(text); if (!o || !Array.isArray(o.log)) throw new Error('keine Sicherung');
  return normalize(o.v === 2 ? o : fromV1(o));
}
// Noch nichts eingetragen: Dann darf eine Sicherung alles ersetzen, und dieser Stand darf nie eine Sicherung überschreiben.
export const unused = s => !['log', 'tests', 'body', 'shin', 'custom'].some(k => s[k].length);
// Zusammenführen statt überschreiben: gleiche ID nur einmal, nichts wird gelöscht.
export function merge(a, b) {
  if (unused(a)) return normalize({ ...b, cur: a.cur });
  const byId = (x, y, key) => { const m = new Map(x.map(e => [key(e), e])); y.forEach(e => { if (!m.has(key(e))) m.set(key(e), e); }); return [...m.values()]; };
  const sig = l => l.date + '|' + l.name + '|' + JSON.stringify(l.items.map(i => [i.name, i.sets, i.sec, i.m]));
  const log = byId(a.log, b.log.filter(l => !a.log.some(x => x.id !== l.id && sig(x) === sig(l))), l => l.id);
  const text = g => g.t.trim().toLowerCase(), goals = byId(a.goals, b.goals, text).map(g => ({ ...g, d: g.d || b.goals.some(x => x.d && text(x) === text(g)) }));
  const targets = { ...b.targets, ...a.targets }; if (a.targets.run5k === 1200 && b.targets.run5k) targets.run5k = b.targets.run5k;
  const plan = JSON.stringify(a.plan) === JSON.stringify(DEFAULT_PLAN) ? b.plan : a.plan, skip = [...new Set([...(a.skip || []), ...(b.skip || [])])];
  return normalize({ ...a, goals, targets, plan, skip, log, tests: byId(a.tests, b.tests, t => t.id), body: byId(a.body, b.body, t => t.date), shin: byId(a.shin, b.shin, t => t.date), custom: byId(a.custom, b.custom, t => t.name.toLowerCase()), whoop: { ...a.whoop, days: { ...b.whoop.days, ...a.whoop.days }, workouts: byId(a.whoop.workouts, b.whoop.workouts, w => w.id) } });
}

/* ---------- Browser ---------- */
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('gym', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function idbGet(k) { try { const d = await idb(); return await new Promise((ok, no) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } catch { return undefined; } }
export async function idbSet(k, v) { try { const d = await idb(); await new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); return true; } catch { return false; } }

export async function load() {
  let raw = null, broken = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  const read = t => { try { const o = JSON.parse(t); return o && Array.isArray(o.log) ? o : null; } catch { return null; } }, a = raw ? read(raw) : null; if (raw && !a) broken = raw;
  if (broken) await idbSet('kaputt-' + iso(new Date()), broken);
  // Die neuere Kopie gewinnt: Bei vollem Speicher landet der letzte Stand nur in der Zweitkopie. Safari lässt IndexedDB manchmal hängen, darum die Frist.
  const m = await Promise.race([idbGet('state'), new Promise(ok => setTimeout(ok, a ? 2000 : 8000))]), b = m ? read(m) : null;
  if (b && (!a || (b.savedAt || '') > (a.savedAt || ''))) return { s: normalize(b), from: 'spiegel' };
  if (a) return { s: normalize(a), from: 'v2' };
  try { const o = JSON.parse(localStorage.getItem(OLD) || 'null'); if (o && Array.isArray(o.log)) return { s: normalize(fromV1(o)), from: 'v1' }; } catch {}
  return { s: empty(), from: 'neu' };
}
let timer = null;
export function save(s) {
  s.savedAt = new Date().toISOString(); const t = JSON.stringify(s); let ok = true;
  try { localStorage.setItem(KEY, t); } catch { ok = false; }
  clearTimeout(timer); timer = setTimeout(() => idbSet('state', t), ok ? 400 : 0);
  return ok;
}

// Steuerung: Speicher laden, zeichnen, auf Tipps reagieren.
import { $, esc, icon, sheet, closeSheet, initSheet, toast, toastAction } from './ui.js';
import { info, machine } from './exercises.js';
import { TESTS } from './plan.js';
import * as C from './calc.js';
import * as W from './views.js';
import { load, save, uid, readPlan, parseBackup, merge, normalize, unused } from './store.js';
import { known as knownIn, pending as pendingIn, take } from './match.js';
import { bindCharts } from './charts.js';
import { unlockAudio, beep, keepAwake } from './timer.js';
import { coachText } from './coach.js';

const FACH = 'gym.fach', FACH_OK = 'gym.fach.ok', now = () => Date.now(), today = () => C.iso(new Date());
let S, V = { tab: 'heute', today: today(), range: 12, more: 40, sug: {}, inbox: [], update: false, install: false, fach: null, syncAt: null, syncErr: '', persist: false, blockOpen: null, pick: null };
let IV = null, IMP = [], confirmFn = null;

/* ---------- Zeichnen ---------- */
function render(top) {
  V.today = today(); const v = $('#v'), sess = V.tab === 'session' && S.cur; if (V.tab === 'session' && !S.cur) V.tab = 'heute';
  if (sess) S.cur.items.forEach(it => { if (it.kind !== 'cardio') V.sug[it.name] = C.suggest(S.log.filter(l => l.id !== S.cur.id), it.name, it.reps, S.cur.date, { soft: W.ready(S, V.today).soft && S.cur.date === V.today, custom: S.custom }); });
  const y = scrollY; v.className = sess ? 'voll' : '';
  try { v.innerHTML = W[sess ? 'session' : V.tab](S, V); }
  catch (e) { console.error(e); v.innerHTML = `<div class="seite"><h1>Hier hakt es</h1><p class="mt">Diese Ansicht lässt sich gerade nicht zeigen. Deine Einträge sind noch da. Sichere sie und schick Claude die Zeile darunter.</p><div class="kode mt2">${esc(e.message)}</div><div class="btns"><button class="btn haupt" data-a="backup">Sicherung speichern</button><button class="btn" data-a="klein">Zur Übersicht</button></div></div>`; }
  $('#nav').innerHTML = W.nav(V.tab); $('#nav').hidden = !!sess; scrollTo(0, top ? 0 : y);
  v.querySelectorAll('.scroll .an').forEach(c => { c.parentElement.scrollLeft = c.offsetLeft - 16; });
  tick();
}
function commit(top) { if (!save(S)) toast('Speicher voll. Mach bitte eine Sicherung.'); render(top); }
function ask(title, text, label, fn) { confirmFn = fn; sheet(title, `<p>${esc(text)}</p><div class="btns"><button class="btn haupt" data-a="ja">${esc(label)}</button><button class="btn leer" data-a="sheet-zu">Abbrechen</button></div>`); }
const upsert = (arr, o) => { const i = arr.findIndex(x => x.date === o.date); if (i >= 0) arr[i] = o; else arr.push(o); arr.sort((a, b) => a.date < b.date ? -1 : 1); };
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= today() ? d : null;

/* ---------- Session ---------- */
function newItem(name, opt, block) {
  const inf = info(name, S.custom), kind = opt?.kind || inf.kind || 'kraft', reps = opt?.reps ?? (kind === 'cardio' ? '' : kind === 'explosiv' ? '5' : inf.u === 'Sek' ? '40' : inf.u === 'm' ? '30' : '8-12');
  if (kind === 'cardio') return { name, kind, reps, sec: null, m: null, hr: null, note: '', block };
  const sug = C.suggest(S.log, name, reps, S.cur.date, { soft: W.ready(S, today()).soft, custom: S.custom }), rr = C.repRange(reps), last = sug.last ? C.working(sug.last.it) : [];
  const sets = Array.from({ length: opt?.sets || 3 }, (_, i) => ({ w: sug.w, r: sug.up || !last.length ? rr?.lo ?? null : (last[i] || last[last.length - 1]).r, done: false }));
  return { name, kind, reps, sets, block };
}
function addItem(name, block) {
  const plan = S.plan.sessions.find(s => s.id === S.cur.sid), opt = plan?.blocks[block]?.options.find(o => o.name === name);
  S.cur.items.push(newItem(name, opt, block)); S.cur.act = S.cur.items.length - 1; V.blockOpen = null; closeSheet(); commit();
  const el = document.querySelector(`[data-a="open"][data-i="${S.cur.act}"]`); if (el) el.parentElement.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
function startSession(id, date) {
  const p = S.plan.sessions.find(s => s.id === id); if (!p) return; const back = date && date !== today();
  S.cur = { id: uid(), sid: id, name: p.name, date: date || today(), start: back ? null : now(), feel: back ? null : W.feelToday(S, today()), rpe: null, items: [], note: '', act: null };
  V.tab = 'session'; V.blockOpen = null; V.sug = {}; closeSheet(); commit(true); if (!back) { unlockAudio(); keepAwake(true); }
  navigator.storage?.persist?.().then(p => { V.persist = p; }).catch(() => {});
}
const clean = c => c.items.map(it => {
  const { block, editSet, orig, t0, sets, ...x } = it; if (it.kind === 'cardio') return x.sec || x.m || x.hr || x.note ? x : null;
  const ok = sets.filter(s => s.done && s.r > 0).map(s => ({ w: s.w || null, r: s.r, ...(s.t ? { t: s.t } : {}) })); return ok.some(s => s.t !== 'w') ? { ...x, sets: ok } : null;
}).filter(Boolean);
function rest(sec) { if (!S.cur || !S.cur.start || !sec) return; S.cur.rest = { end: now() + sec * 1000, dur: sec, rung: false }; }
const cur = el => S.cur.items[+el.dataset.i];
// Ändern abbrechen: der Satz bekommt seine alten Werte zurück.
function undoEdit(it) { if (it.editSet != null && it.orig) it.sets[it.editSet] = it.orig; delete it.editSet; delete it.orig; }
function stopWatch(it) { if (!it.t0) return false; it.sec = Math.round((now() - it.t0) / 1000); delete it.t0; return true; }

/* ---------- Uhren ---------- */
function tick() {
  document.querySelectorAll('[data-dauer]').forEach(e => { e.textContent = C.fmtTime((now() - +e.dataset.dauer) / 1000); });
  document.querySelectorAll('[data-uhr]').forEach(e => { e.textContent = C.fmtTime((now() - +e.dataset.uhr) / 1000); });
  const T = $('#timer'), r = S?.cur?.rest;
  if (r) {
    const left = Math.ceil((r.end - now()) / 1000);
    if (left <= 0 && !r.rung) { r.rung = true; save(S); if (S.set.sound && left > -5) beep(); }
    if (left < -30) { delete S.cur.rest; save(S); }
  }
  const show = V.tab === 'session' && S.cur?.rest && !$('#sheet').open; T.hidden = !show;
  if (show) {
    const left = Math.max(0, Math.ceil((r.end - now()) / 1000)), over = left === 0; T.classList.toggle('um', over);
    if (T.dataset.m !== String(over)) { T.dataset.m = over; T.innerHTML = `<div class="lauf"></div><div class="in"><div class="gross num"></div><div class="w sm">${over ? 'Weiter geht’s' : 'Pause'}</div>${over ? '' : '<button class="btn klein" data-a="rest-plus">+30 s</button>'}<button class="btn klein" data-a="rest-weg">${over ? 'Okay' : 'Überspringen'}</button></div>`; }
    $('.gross', T).textContent = C.fmtTime(left); $('.lauf', T).style.transform = `scaleX(${Math.min(1, Math.max(0, (r.end - now()) / 1000 / r.dur))})`;
  } else T.dataset.m = '';
  if (IV) tickInterval();
}
function tickInterval() {
  const el = $('#iv'); if (!el) return; const e = (now() - IV.t0) / 1000, round = IV.work + IV.rest, total = IV.n * round - IV.rest;
  if (e < 0) { el.innerHTML = `<p class="dim">Gleich geht’s los</p><div class="uhr num">${Math.ceil(-e)}</div>`; return; }
  if (e >= total) { if (!IV.end) { IV.end = true; if (S.set.sound) beep(); stopInterval(total); } return; }
  const k = Math.floor(e / round), p = e - k * round, work = p < IV.work, left = Math.ceil(work ? IV.work - p : round - p), key = k + (work ? 'a' : 'p');
  if (IV.key !== key) { if (IV.key != null || S.set.sound) S.set.sound && beep(); IV.key = key; }
  el.innerHTML = `<p style="text-align:center"><b>${work ? 'Hart' : 'Locker'}</b> <span class="dim">Runde ${k + 1} von ${IV.n}</span></p><div class="uhr num" style="font-size:112px;color:${work ? 'var(--schein)' : 'var(--schnee)'}">${C.fmtTime(left)}</div>`;
}
function stopInterval(sec) {
  if (!IV) return; const iv = IV, it = S.cur?.items[iv.i], round = iv.work + iv.rest, done = Math.min(iv.n, Math.floor(sec / round) + (sec % round >= iv.work ? 1 : 0)); IV = null; if (S.cur) delete S.cur.iv;
  if (it && sec >= 20) {
    const t = `${done}× ${C.fmtTime(iv.work)} / ${C.fmtTime(iv.rest)}`, longer = it.sec > sec; if (!longer) it.sec = Math.round(sec);
    if (done && !(it.note || '').includes(t)) it.note = [it.note, t].filter(Boolean).join(', '); toast(longer ? `${done} ${done === 1 ? 'Runde' : 'Runden'} notiert, deine Zeit bleibt` : `${C.fmtTime(sec)} eingetragen`);
  }
  closeSheet(); if (S.cur && !S.cur.rest) keepAwake(true); commit();
}
function openInterval(iv) {
  IV = { ...iv, key: null }; S.cur.iv = iv; delete S.cur.rest; save(S); keepAwake(true);
  sheet('Intervalle', '<div id="iv" style="min-height:190px"></div><div class="btns"><button class="btn leer" data-a="iv-stop">Beenden und eintragen</button></div>', () => { if (IV) stopInterval((now() - IV.t0) / 1000); }, { fest: true }); tick();
}

/* ---------- Abgleich, Dateien, Sicherung ---------- */
const known = a => knownIn(a, S.log, S.skip || []), pending = list => pendingIn(list, S.log, S.skip || []);
const takeImport = list => take(list, S.log, S.skip ||= [], uid);
// Erst probeweise zeichnen, dann übernehmen: Eine kaputte Sicherung soll die App nicht lahmlegen.
function takeBackup(b) { const s = merge(S, b), n = s.log.length - S.log.length; ['heute', 'verlauf', 'form', 'ziele', 'mehr'].forEach(k => W[k](s, V)); S = s; return n; }
function showImport(list) { IMP = list; sheet(list.length === 1 ? 'Neue Einheit' : `${list.length} neue Einheiten`, W.importSheet(list)); }
async function takeFiles(files) {
  const { readFile } = await import('./files.js'); let act = [], days = 0, note = '', added = null;
  for (const f of files) {
    if (f.size > 80e6) { note = `${f.name} ist zu groß.`; continue; }
    const r = await readFile(f.name, new Uint8Array(await f.arrayBuffer())); if (r.note) note = r.note;
    if (r.kind === 'backup') { try { added = takeBackup(parseBackup(r.text)); } catch { note = 'Diese Sicherung kann ich nicht lesen.'; } continue; }
    const d = Object.keys(r.days || {}); days += d.length; Object.assign(S.whoop.days, r.days || {});
    const ids = new Set(S.whoop.workouts.map(w => w.id)); (r.workouts || []).forEach(w => { if (!ids.has(w.id)) S.whoop.workouts.push(w); });
    act.push(...(r.activities || []));
  }
  commit(); const p = pending(act);
  if (p.length) { showImport(p); if (note) toast(note); return; }
  toast(added != null ? (added ? `${added} ${added === 1 ? 'Session' : 'Sessions'} dazugekommen` : 'Alles davon war schon da') : days ? `${days} WHOOP-Tage übernommen` : act.length ? 'Diese Einheiten sind schon drin' : note || 'In der Datei war nichts, das ich lesen kann.');
  if (note && (days || added != null)) setTimeout(() => toast(note), 2900);
}
function pickFile(multiple) {
  const i = document.createElement('input'); i.type = 'file'; i.multiple = multiple; i.style.cssText = 'position:fixed;left:-99px;opacity:0'; document.body.append(i);
  i.addEventListener('change', () => { const f = [...i.files]; i.remove(); if (f.length) { closeSheet(); takeFiles(f).catch(() => toast('Die Datei ließ sich nicht lesen.')); } }); i.addEventListener('cancel', () => i.remove()); i.click();
}
const exportState = () => { const { cur, whoop, ...s } = S; return { ...s, cur: null, whoop: { ...whoop, days: Object.fromEntries(Object.entries(whoop.days).filter(([, d]) => d.src !== 'api')), workouts: whoop.workouts.filter(w => w.src !== 'api') } }; };
async function shareBackup() {
  const name = `gym-sicherung-${today()}.json`, file = new File([JSON.stringify(exportState())], name, { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [file] }) && /iP(hone|ad)|Android/.test(navigator.userAgent)) await navigator.share({ files: [file] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); } S.exp.backup = today(); commit(); toast('Sicherung gespeichert'); }
  catch (e) { if (e.name !== 'AbortError') toast('Das Teilen hat nicht geklappt.'); }
}
// Die Sicherung im Fach nie mit einem leeren oder fremden Stand überschreiben: Beim ersten Mal erst nachsehen, was dort liegt.
async function backupToFach(F) {
  let ok = false; try { ok = localStorage.getItem(FACH_OK) === '1'; } catch {}
  if (!ok) {
    const r = await F.get(V.fach, 'sicherung'), b = r && Array.isArray(r.obj?.log) ? normalize(r.obj) : null, n = b ? b.log.filter(l => !S.log.some(x => x.id === l.id)).length : 0;
    if (n || (b && unused(S) && !unused(b))) { V.alt = { b, n, at: r.at }; return; }
    if (unused(S)) return; try { localStorage.setItem(FACH_OK, '1'); } catch {}
  }
  if (!unused(S)) await F.put(V.fach, 'sicherung', exportState());
}
let syncing = false;
async function sync(loud) {
  if (!V.fach || syncing) return; if (!navigator.onLine) { if (loud) toast('Kein Internet.'); return; } syncing = true;
  try {
    const F = await import('./fach.js'), r = await F.get(V.fach, 'daten'); V.syncErr = '';
    if (r) {
      V.syncAt = r.at; const { whoop: w, garmin: g } = r.obj;
      if (w?.status === 'ok') { S.whoop.days = { ...Object.fromEntries(Object.entries(S.whoop.days).filter(([, d]) => d.src !== 'api')) }; for (const d in w.days) if (/^\d{4}-\d{2}-\d{2}$/.test(d)) S.whoop.days[d] ||= w.days[d]; S.whoop.workouts = [...S.whoop.workouts.filter(x => x.src !== 'api'), ...(w.workouts || [])]; S.whoop.at = r.at; }
      if (g?.status === 'ok') V.inbox = pending(g.activities || []);
      V.syncErr = [w, g].filter(x => x && !['ok', 'aus'].includes(x.status)).map(x => x.text).join(' '); S.whoop = C.pruneWhoop(S.whoop, today()); save(S);
    }
    if (loud) toast(V.syncErr || (r ? 'Abgeglichen' : 'Verbunden. Der Mac hat noch nichts geschickt.')); await backupToFach(F);
  } catch (e) { V.syncErr = e.message; if (loud) toast(e.message); }
  finally { syncing = false; if (!$('#sheet').open && !document.activeElement?.matches('input,textarea')) { render(); if (V.alt && V.tab !== 'session' && !V.altSeen) { V.altSeen = true; A.alt(); } } }
}
async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = $('#kopie'); if (t) { getSelection().selectAllChildren(t); return document.execCommand('copy'); } return false; } }

/* ---------- Tipps ---------- */
const A = {
  tab(e) { V.tab = e.dataset.t; V.blockOpen = null; render(true); },
  'sheet-zu'() { closeSheet(); }, toast() { toastAction(); }, ja() { const f = confirmFn; confirmFn = null; closeSheet(); if (f) f(); },
  update() { V.apply = true; navigator.serviceWorker.getRegistration().then(r => { if (r?.waiting) r.waiting.postMessage('los'); else location.reload(); }); },
  feel(e) { const v = e.dataset.v; S.feel = W.feelToday(S, today()) === v ? null : { date: today(), v }; commit(); },
  start(e) { startSession(e.dataset.id); },
  weiter() { V.tab = 'session'; render(true); if (S.cur.start) { unlockAudio(); keepAwake(true); } }, klein() { V.tab = 'heute'; keepAwake(false); render(true); },
  nachtrag() { if (S.cur) return toast('Beende erst deine laufende Session.'); sheet('Nachtragen', `<label class="feld"><span>Wann war das?</span><input id="n-date" type="date" value="${C.addDays(today(), -1)}" max="${today()}"></label><p class="mt2"><b>Was hast du gemacht?</b></p><div class="liste">${S.plan.sessions.map(s => `<button data-a="nachtrag-los" data-id="${esc(s.id)}"><div class="w"><b>${esc(s.name)}</b></div><span class="pfeil">${icon.rechts}</span></button>`).join('')}</div>`); },
  'nachtrag-los'(e) { const d = validDate($('#n-date').value); if (!d) return toast('Wähl ein Datum, das nicht in der Zukunft liegt.'); startSession(e.dataset.id, d); },
  'hm-info'() { sheet('Höhenmeter', `<p>Die Linie auf „Heute“ zeigt deine letzten zwölf Wochen. Je mehr du trainierst, desto höher steigt sie.</p><p class="mt">Ein harter Satz bringt ${C.HM_SET} Höhenmeter, eine Minute Ausdauer ${C.HM_MIN}. Das ist ein Spiel für die lange Strecke und keine Physik.</p><div class="liste">${C.PEAKS.map(([p, h]) => `<div><span class="haken ${C.climb(S.log).round || C.climb(S.log).alt >= h ? 'an' : ''}">${C.climb(S.log).round || C.climb(S.log).alt >= h ? icon.haken : ''}</span><div class="w">${p}</div><span class="num dim">${C.fmtNum(h, 0)} m</span></div>`).join('')}</div>`); },

  open(e) { const i = +e.dataset.i; S.cur.items.forEach(undoEdit); S.cur.act = S.cur.act === i ? null : i; commit(); },
  add(e) {
    const name = e.dataset.n, block = e.dataset.b != null ? +e.dataset.b : V.pick;
    if (!C.allowed(name, S.shinMode, S.custom)) return ask('Mit Aufprall', `${name} belastet dein Schienbein, und das steht gerade auf ${S.shinMode === 'gesperrt' ? 'Schonen' : 'Aufbau'}. Nimm es nur, wenn dein Arzt es erlaubt hat.`, 'Trotzdem nehmen', () => addItem(name, block)); addItem(name, block);
  },
  block(e) { V.blockOpen = +e.dataset.b; render(); },
  pick(e) {
    V.pick = +e.dataset.b; V.kind = 'alle';
    sheet('Übung aussuchen', `<label class="feld"><span>Suchen oder eigene eintippen</span><input id="q" autocomplete="off" autocapitalize="sentences" placeholder="z. B. Rudern"></label><div class="chips">${[['alle', 'Alle'], ['kraft', 'Kraft'], ['explosiv', 'Explosiv'], ['cardio', 'Ausdauer']].map(([v, l]) => `<button class="chip ${v === 'alle' ? 'an' : ''}" data-a="pick-kind" data-v="${v}">${l}</button>`).join('')}</div><div id="treffer">${W.pickSheet(S, '', 'alle')}</div>`, null, { hoch: true });
  },
  'pick-kind'(e) { V.kind = e.dataset.v; e.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('an', c === e)); $('#treffer').innerHTML = W.pickSheet(S, $('#q').value, V.kind); },
  own(e) { sheet('Eigene Übung', W.ownSheet(e.dataset.n)); },
  one(e) { e.parentElement.querySelectorAll('.wahl').forEach(c => c.classList.toggle('an', c === e)); },
  many(e) { const on = e.classList.toggle('an'); e.setAttribute('aria-pressed', on); },
  'own-save'() {
    const name = $('#o-name').value.trim(); if (!name) return toast('Gib der Übung einen Namen.'); const vals = k => [...document.querySelectorAll(`[data-many="${k}"] .an`)].map(x => x.dataset.v);
    if (!S.custom.some(c => c.name.toLowerCase() === name.toLowerCase())) S.custom.push({ name, kind: $('[data-one="kind"] .an').dataset.v, main: vals('main'), side: [], u: 'Wdh', step: 2.5, ...(vals('imp')[0] ? { imp: 'sprung' } : {}) }); addItem(name, V.pick);
  },
  step(e) { const inp = $('#in-' + e.dataset.f), v = Math.max(0, Math.round(((C.num(inp.value) || 0) + +e.dataset.d) * 100) / 100); inp.value = C.fmtNum(v, 2).replace(/\./g, ''); setField(e.dataset.f, v); },
  'set-done'(e) {
    const it = cur(e), a = W.activeSet(it), s = it.sets[a], edit = it.editSet != null; if (!s) return; if (!(s.r > 0)) { $('#in-r').focus(); return toast('Trag noch ein, wie viele du geschafft hast.'); }
    s.done = true; delete it.editSet; delete it.orig;
    if (!edit) { it.sets.slice(a + 1).forEach(x => { if (!x.done && s.t !== 'w' && x.t !== 'w') { x.w = s.w; if (x.r == null) x.r = s.r; } }); rest(s.t === 'w' ? Math.min(60, S.set.rest) : S.set.rest); }
    commit();
  },
  'set-edit'(e) { const it = cur(e); undoEdit(it); it.editSet = +e.dataset.k; it.orig = { ...it.sets[it.editSet] }; commit(); }, 'set-cancel'(e) { undoEdit(cur(e)); commit(); },
  'set-del'(e) { const it = cur(e); it.sets.splice(it.editSet, 1); delete it.editSet; delete it.orig; commit(); }, 'set-skip'(e) { const it = cur(e); it.sets.splice(W.activeSet(it), 1); commit(); },
  'set-add'(e) { const it = cur(e), l = it.sets[it.sets.length - 1]; it.sets.push({ w: l?.w ?? null, r: l?.r ?? null, done: false }); commit(); },
  warmup(e) { const it = cur(e), s = it.sets[W.activeSet(it)]; it.sets.unshift(...C.warmup(s.w, info(it.name, S.custom).step)); commit(); },
  'ex-del'(e) { const i = +e.dataset.i, it = S.cur.items[i]; S.cur.items.splice(i, 1); S.cur.act = null; commit(); toast(`${it.name} entfernt`, 'Zurückholen', () => { if (S.cur) { S.cur.items.splice(i, 0, it); S.cur.act = i; commit(); } }); },
  'ex-info'(e) { sheet(e.dataset.n, W.exSheet(S, e.dataset.n)); },
  watch(e) { cur(e).t0 = now(); keepAwake(true); commit(); }, 'watch-stop'(e) { stopWatch(cur(e)); commit(); },
  intervall(e) {
    const i = +e.dataset.i, d = C.parseIv(S.cur.items[i].reps) || { n: 6, work: 60, rest: 60 }; V.iv = i;
    sheet('Intervalle', `<div class="felder"><label class="feld ganz"><span>Runden</span><input id="i-n" inputmode="numeric" autocomplete="off" value="${d.n}"></label><label class="feld"><span>Hart (min:sek)</span><input id="i-w" inputmode="text" autocomplete="off" value="${C.fmtTime(d.work)}"></label><label class="feld"><span>Locker (min:sek)</span><input id="i-r" inputmode="text" autocomplete="off" value="${C.fmtTime(d.rest)}"></label></div><p class="sm dim mt">Am Anfang jeder Phase piept es. Das Handy bleibt dabei an.</p><div class="btns"><button class="btn haupt" data-a="iv-los">Los</button></div>`);
  },
  'iv-los'() {
    const n = Math.round(C.num($('#i-n').value) || 0), work = C.readTime($('#i-w').value, true), r = C.readTime($('#i-r').value, true) ?? 0; if (!(n > 0 && n <= 99) || !(work >= 5)) return toast('Schau noch mal auf Runden und Zeiten.');
    unlockAudio(); openInterval({ i: V.iv, n, work, rest: r, t0: now() + 5000 });
  },
  'iv-stop'() { if (IV) stopInterval((now() - IV.t0) / 1000); },
  'rest-plus'() { S.cur.rest.end += 30000; S.cur.rest.dur += 30; save(S); tick(); }, 'rest-weg'() { delete S.cur.rest; save(S); tick(); },
  finish() {
    const c = S.cur; c.items.forEach(it => { if (it.editSet != null && it.sets[it.editSet]?.r > 0) { delete it.editSet; delete it.orig; } else undoEdit(it); });
    if (c.items.map(stopWatch).some(Boolean)) { commit(); toast('Stoppuhr angehalten und eingetragen'); }
    if (!clean(c).length) return c.edit ? toast('Hier ist kein Satz mehr drin. Lösch die Session lieber im Verlauf.') : ask('Noch nichts eingetragen', 'Bisher ist kein Satz abgehakt und keine Ausdauer eingetragen. Willst du die Session verwerfen?', 'Verwerfen', () => { S.cur = null; keepAwake(false); V.tab = 'heute'; commit(true); });
    const m = c.start ? Math.round((now() - c.start) / 60000) : null; V.min = m && m <= 240 ? m : null; sheet(c.edit ? 'Änderungen speichern' : 'Session beenden', W.finishSheet(S, V));
  },
  rpe(e) { const v = +e.dataset.v; S.cur.rpe = S.cur.rpe === v ? null : v; save(S); e.parentElement.querySelectorAll('.wahl').forEach(c => { const on = +c.dataset.v === S.cur.rpe; c.classList.toggle('an', on); c.setAttribute('aria-pressed', on); }); },
  'save-session'() {
    const c = S.cur, date = validDate($('#f-date').value); if (!date) return toast('Das Datum passt nicht.'); const min = C.num($('#f-min').value);
    const old = c.edit && S.log.find(x => x.id === c.id), l = { ...(old || {}), id: c.id, sid: c.sid, name: c.name, date, min: min > 0 ? Math.round(min) : null, rpe: c.rpe || null, feel: c.feel || null, items: clean(c), note: $('#f-note').value.trim() };
    const recs = c.edit ? [] : C.records(S.log.filter(x => x.date <= date), l, S.custom), edit = c.edit; S.log = [...S.log.filter(x => x.id !== l.id), l].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    S.cur = null; keepAwake(false); V.tab = edit ? 'verlauf' : 'heute'; commit(true); if (edit) { closeSheet(); toast('Gespeichert'); } else sheet('Gespeichert', W.doneSheet(S, l, recs)); sync();
  },
  discard() { const c = S.cur, go = () => { S.cur = null; keepAwake(false); V.tab = c.edit ? 'verlauf' : 'heute'; commit(true); toast(c.edit ? 'Änderungen verworfen' : 'Session verworfen', 'Zurückholen', () => { if (!S.cur) { S.cur = c; V.tab = 'session'; commit(true); } }); }; if (!clean(c).length) return go(); ask(c.edit ? 'Änderungen verwerfen?' : 'Session verwerfen?', c.edit ? 'Die Session bleibt so, wie sie vorher war.' : 'Alles, was du gerade eingetragen hast, wird nicht gespeichert.', 'Verwerfen', go); },

  more() { V.more += 60; render(); },
  log(e) { const l = S.log.find(x => x.id === e.dataset.id); if (l) sheet(l.name, W.logSheet(S, l)); },
  'log-edit'(e) { if (S.cur) return toast('Beende erst deine laufende Session.'); const l = structuredClone(S.log.find(x => x.id === e.dataset.id)); S.cur = { ...l, edit: true, start: null, act: null, items: l.items.map(it => ({ ...it, block: 0, ...(it.sets ? { sets: it.sets.map(s => ({ ...s, done: true })) } : {}) })) }; V.tab = 'session'; closeSheet(); commit(true); },
  'log-del'(e) { const l = S.log.find(x => x.id === e.dataset.id); ask('Session löschen?', `${l.name} vom ${C.fmtDate(l.date)} verschwindet aus Verlauf und Statistik.`, 'Löschen', () => { S.log = S.log.filter(x => x !== l); commit(); toast('Gelöscht', 'Zurückholen', () => { S.log = [...S.log, l].sort((a, b) => a.date < b.date ? -1 : 1); commit(); }); }); },

  range(e) { V.range = +e.dataset.v; render(); }, 'form-ex'(e) { V.ex = e.dataset.n; render(); }, 'form-mc'(e) { V.mc = e.dataset.n; render(); },
  kg() { const l = S.body[S.body.length - 1]; sheet('Körpergewicht', `<div class="felder"><label class="feld"><span>Kilo</span><input id="k-v" inputmode="decimal" autocomplete="off" value="${l ? C.fmtNum(l.kg) : ''}"></label><label class="feld"><span>Datum</span><input id="k-d" type="date" value="${today()}" max="${today()}"></label></div><div class="btns"><button class="btn haupt" data-a="kg-save">Speichern</button></div>`); },
  'kg-save'() { const kg = C.num($('#k-v').value), date = validDate($('#k-d').value); if (!(kg >= 30 && kg <= 250) || !date) return toast('Schau noch mal auf Gewicht und Datum.'); upsert(S.body, { date, kg }); closeSheet(); commit(); toast('Gespeichert'); },
  shin() { const p = S.shin.find(x => x.date === today()); sheet('Schienbein heute', `<p>Wie stark tut es weh? 0 heißt gar nicht, 10 heißt kaum auszuhalten.</p><div class="zehn">${Array.from({ length: 11 }, (_, i) => `<button class="wahl ${p?.p === i ? 'an' : ''}" data-a="shin-save" data-v="${i}">${i}</button>`).join('')}</div><p class="sm dim mt2">Am besten jeden Morgen nach den ersten Schritten. Das ersetzt keinen Arzt.</p>`); },
  'shin-save'(e) { upsert(S.shin, { date: today(), p: +e.dataset.v }); closeSheet(); commit(); toast('Eingetragen'); },

  goal(e) { const g = S.goals.find(x => x.id === e.dataset.id); g.d = !g.d; commit(); if (g.d) toast('Ziel erreicht. Stark!'); },
  'goal-new'() { sheet('Neues Ziel', `<label class="feld"><span>Was willst du schaffen?</span><input id="g-t" autocomplete="off" maxlength="120" placeholder="z. B. Muscle-up"></label><div class="btns"><button class="btn haupt" data-a="goal-save">Speichern</button></div>`); $('#g-t').focus(); },
  'goal-edit'(e) { const g = S.goals.find(x => x.id === e.dataset.id); sheet('Ziel ändern', `<label class="feld"><span>Was willst du schaffen?</span><input id="g-t" autocomplete="off" maxlength="120" value="${esc(g.t)}"></label><div class="btns"><button class="btn haupt" data-a="goal-save" data-id="${esc(g.id)}">Speichern</button><button class="btn weg" data-a="goal-del" data-id="${esc(g.id)}">Löschen</button></div>`); },
  'goal-save'(e) { const t = $('#g-t').value.trim(); if (!t) return toast('Schreib dein Ziel dazu.'); const g = S.goals.find(x => x.id === e.dataset.id); if (g) g.t = t; else S.goals.push({ id: uid(), t, d: false }); closeSheet(); commit(); },
  'goal-del'(e) { const i = S.goals.findIndex(x => x.id === e.dataset.id), g = S.goals[i]; S.goals.splice(i, 1); closeSheet(); commit(); toast('Ziel gelöscht', 'Zurückholen', () => { S.goals.splice(i, 0, g); commit(); }); },
  test(e) { const x = TESTS.find(y => y.id === e.dataset.id); sheet(x.name, W.testSheet(S, V, x.id)); },
  'test-save'(e) { const x = TESTS.find(y => y.id === e.dataset.id), v = x.u === 'zeit' ? C.readTime($('#t-v').value, x.short) : C.num($('#t-v').value), date = validDate($('#t-d').value); if (!(v > 0) || !date) return toast(x.u === 'zeit' ? 'Schreib die Zeit so: 21:30' : 'Trag eine Zahl ein.'); const pts = C.testSeries(x, S.tests, S.log), b = C.bestTest(x, pts); S.tests.push({ id: uid(), test: x.id, date, v }); commit(); sheet(x.name, W.testSheet(S, V, x.id)); toast(b && (x.dir < 0 ? v < b.v : v > b.v) ? 'Neuer Bestwert!' : 'Gespeichert'); },
  'test-del'(e) { const t = S.tests.find(y => y.id === e.dataset.id), x = TESTS.find(y => y.id === e.dataset.t); S.tests = S.tests.filter(y => y !== t); commit(); sheet(x.name, W.testSheet(S, V, x.id)); toast('Gelöscht', 'Zurückholen', () => { S.tests.push(t); commit(); if ($('#sheet').open) sheet(x.name, W.testSheet(S, V, x.id)); }); },
  'target-save'(e) { const x = TESTS.find(y => y.id === e.dataset.id), raw = $('#t-t').value.trim(), v = x.u === 'zeit' ? C.readTime(raw, x.short) : C.num(raw); if (raw && !(v > 0)) return toast('Diese Zahl verstehe ich nicht.'); if (raw) S.targets[x.id] = v; else delete S.targets[x.id]; commit(); sheet(x.name, W.testSheet(S, V, x.id)); toast('Ziel gespeichert'); },

  coach() { const t = coachText(S, today()); sheet('Training an Claude schicken', `<p>Kopieren, im Chat einfügen, abschicken. Claude schaut drüber und schickt dir einen neuen Plan zurück.</p><div class="btns"><button class="btn haupt" data-a="coach-copy">Text kopieren</button></div><div class="kode mt2" id="kopie">${esc(t)}</div>`); },
  async 'coach-copy'() { toast(await copy($('#kopie').textContent) ? 'Kopiert. Ab damit in den Chat.' : 'Kopieren ging nicht. Markier den Text und kopier ihn von Hand.'); },
  plan() { sheet('Neuen Plan einfügen', `<p>Kopier die Antwort von Claude, auch der ganze Text drumherum ist okay.</p><label class="feld mt"><span>Plan</span><textarea id="p-t" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea></label><div class="btns"><button class="btn haupt" data-a="plan-save">Plan übernehmen</button><button class="btn" data-a="plan-paste">Einfügen</button></div>`); },
  async 'plan-paste'() { try { $('#p-t').value = await navigator.clipboard.readText(); } catch { toast('Halt den Finger ins Feld und wähl „Einsetzen“.'); } },
  'plan-save'() { const p = readPlan($('#p-t').value); if (!p) return toast('Darin finde ich keinen vollständigen Plan. Kopier die Antwort noch mal ganz.'); const old = S.plan; S.plan = p; closeSheet(); commit(); toast('Neuer Plan ist drin', 'Zurück', () => { S.plan = old; commit(); }); },
  fach() {
    sheet('WHOOP und Garmin', V.fach ? `<p>${V.syncErr ? esc(V.syncErr) : 'Dein Mac holt die Werte und legt sie verschlüsselt ab. Hier werden sie entschlüsselt.'}</p><p class="sm dim mt">WHOOP-Werte aus der Schnittstelle bleiben 30 Tage in der App, das gibt WHOOP so vor. Für die lange Sicht liest du ab und zu den WHOOP-Export ein.</p><div class="btns"><button class="btn haupt" data-a="fach-sync">Jetzt abgleichen</button><button class="btn weg" data-a="fach-weg">Trennen</button></div>`
      : `<p>Eine Web-App darf WHOOP und Garmin nicht direkt fragen. Darum holt dein Mac die Werte und legt sie verschlüsselt in ein Fach, das nur deine App öffnen kann.</p><ol class="schritte"><li>Sag Claude im Chat „Richte den Gym-Abgleich ein“. Ihr macht das zusammen am Mac.</li><li>Am Ende hast du einen Kopplungscode. Den setzt du hier ein.</li></ol><label class="feld mt"><span>Kopplungscode</span><textarea id="c-t" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="GYM1…"></textarea></label><div class="btns"><button class="btn haupt" data-a="fach-an">Verbinden</button></div>`);
  },
  async 'fach-an'() { const raw = $('#c-t').value; const { parseCode } = await import('./fach.js'); if (!parseCode(raw)) return toast('Der Code ist nicht vollständig. Kopier ihn am Mac noch mal.'); V.fach = raw.replace(/\s/g, ''); V.alt = null; V.altSeen = false; try { localStorage.setItem(FACH, V.fach); localStorage.removeItem(FACH_OK); } catch {} closeSheet(); render(); sync(true); },
  alt() { const a = V.alt; if (!a) return; sheet('Sicherung gefunden', `<p>In deinem Fach liegen ${a.n} ${a.n === 1 ? 'Session' : 'Sessions'}, die auf diesem Handy fehlen. Die Sicherung ist vom ${C.fmtDate(C.iso(new Date(a.at)))}</p><div class="btns"><button class="btn haupt" data-a="alt-ja">Zurückholen</button><button class="btn leer" data-a="alt-nein">Ohne sie weitermachen</button></div>`); },
  'alt-ja'() { try { const n = takeBackup(V.alt.b); V.alt = null; closeSheet(); commit(true); toast(`${n} ${n === 1 ? 'Session' : 'Sessions'} zurückgeholt`); sync(); } catch { toast('Diese Sicherung kann ich nicht lesen.'); } },
  'alt-nein'() { ask('Wirklich ohne die Sicherung?', 'Beim nächsten Abgleich wird sie durch den Stand auf diesem Handy ersetzt.', 'Ohne sie weitermachen', () => { V.alt = null; try { localStorage.setItem(FACH_OK, '1'); } catch {} sync(); }); },
  'fach-sync'() { V.altSeen = false; closeSheet(); sync(true); }, 'fach-weg'() { ask('Verbindung trennen?', 'Die App holt dann keine neuen Werte mehr. Deine Trainings bleiben.', 'Trennen', () => { try { localStorage.removeItem(FACH); localStorage.removeItem(FACH_OK); } catch {} V.fach = null; V.alt = null; V.inbox = []; V.syncErr = ''; S.whoop.days = Object.fromEntries(Object.entries(S.whoop.days).filter(([, d]) => d.src !== 'api')); S.whoop.workouts = S.whoop.workouts.filter(w => w.src !== 'api'); commit(); }); },
  datei() { sheet('Datei einlesen', `<p><b>WHOOP:</b> Lass dir in der WHOOP-App deine Daten exportieren und nimm die ZIP-Datei aus der Mail.</p><p class="mt"><b>Garmin oder Brustgurt:</b> Exportier das Training als FIT, TCX oder GPX aus der App, die es aufgenommen hat.</p><p class="sm dim mt">Die Dateien werden nur auf diesem Handy gelesen und nirgends hochgeladen.</p><div class="btns"><button class="btn haupt" data-a="datei-los">Datei aussuchen</button></div>`); },
  'datei-los'() { pickFile(true); }, inbox() { showImport(V.inbox); },
  imp(e) { IMP[+e.dataset.i].do = e.dataset.v; e.parentElement.querySelectorAll('.chip').forEach(c => { c.classList.toggle('an', c === e); c.setAttribute('aria-pressed', c === e); }); },
  'imp-save'() { const n = takeImport(IMP); IMP = []; V.inbox = V.inbox.filter(a => !known(a)); closeSheet(); commit(); toast(n ? `${n} ${n === 1 ? 'Einheit' : 'Einheiten'} übernommen` : 'Übersprungen'); },
  'shin-mode'(e) { const v = e.dataset.v, set = () => { S.shinMode = v; commit(); toast({ gesperrt: 'Laufen und Springen sind ausgeblendet', aufbau: 'Geh-Lauf-Wechsel ist jetzt dabei', frei: 'Alle Übungen sind wieder da' }[v]); }; if (v === 'gesperrt' || v === S.shinMode || (v === 'aufbau' && S.shinMode === 'frei')) return set(); ask(v === 'frei' ? 'Wieder alles freigeben?' : 'Mit dem Aufbau anfangen?', 'Hat dein Arzt das erlaubt? Dann los. Trag jeden Morgen dein Schienbein ein, damit du früh merkst, wenn es zu viel wird.', 'Ja, erlaubt', set); },
  rest(e) { S.set.rest = +e.dataset.v; commit(); }, sound() { S.set.sound = !S.set.sound; if (S.set.sound) { unlockAudio(); beep(); } commit(); },
  backup() { shareBackup(); }, restore() { pickFile(false); },
};
function setField(f, v) { const it = S.cur?.items[S.cur.act], s = it?.sets?.[W.activeSet(it)]; if (!s) return; s[f] = f === 'w' ? (v || null) : v; save(S); }

let hold = null, held = false;
const stopHold = () => { clearTimeout(hold); clearInterval(hold); hold = null; };
// Nach einem Neustart mitten im Training: erster Tipp schaltet Ton und Dauer-Bildschirm wieder ein.
document.addEventListener('pointerdown', () => { if (S?.cur?.start && V.tab === 'session') { unlockAudio(); keepAwake(true); } });
document.addEventListener('pointerdown', e => { const b = e.target.closest?.('[data-a="step"]'); held = false; stopHold(); if (b) hold = setTimeout(() => { held = true; hold = setInterval(() => A.step(b), 90); }, 420); });
['pointerup', 'pointercancel', 'blur'].forEach(t => addEventListener(t, stopHold)); document.addEventListener('contextmenu', e => { if (e.target.closest?.('[data-a="step"]')) e.preventDefault(); });
document.addEventListener('click', e => { const b = e.target.closest?.('[data-a]'); if (!b) return; if (b.dataset.a === 'step' && held) { held = false; return; } const f = A[b.dataset.a]; if (f) f(b); });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.in) { const v = C.num(t.value); return setField(d.in, v == null ? null : Math.max(0, v)); }
  if (d.c && S.cur) {
    const it = S.cur.items[+d.i], g = k => document.querySelector(`[data-c="${k}"][data-i="${d.i}"]`).value;
    if (d.c === 'min' || d.c === 's') { const m = C.num(g('min')), s = C.num(g('s')); it.sec = m == null && s == null ? null : Math.max(0, Math.round((m || 0) * 60 + (s || 0))) || null; } else if (d.c === 'note') it.note = t.value; else { const v = d.c === 'm' ? C.readMeters(t.value) : C.num(t.value); it[d.c] = v > 0 ? v : null; }
    document.querySelector(`[data-pace="${d.i}"]`).textContent = C.paceText(it.sec, it.m, machine(it.name)); return save(S);
  }
  // Beenden-Blatt sofort sichern, damit nichts weg ist, wenn es zugeht.
  if (S.cur && t.id === 'f-note') { S.cur.note = t.value; return save(S); }
  if (S.cur && t.id === 'f-min') { const v = C.num(t.value); S.cur.min = v > 0 ? Math.round(v) : null; return save(S); }
  if (S.cur && t.id === 'f-date') { const v = validDate(t.value); if (v) { S.cur.date = v; save(S); } return; }
  if (t.id === 'q') $('#treffer').innerHTML = W.pickSheet(S, t.value, V.kind);
});
document.addEventListener('focusin', e => { if (e.target.matches?.('input[inputmode]')) setTimeout(() => { try { e.target.select(); } catch {} }, 0); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('input')) e.target.blur(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; if (S?.cur?.start && V.tab === 'session') keepAwake(true); if (V.today !== today()) render(); tick(); checkUpdate(); if (!S?.cur) sync(); });

/* ---------- Start ---------- */
let lastCheck = 0;
function checkUpdate() { if (now() - lastCheck < 6e5) return; lastCheck = now(); navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); }
function initWorker() {
  if (!('serviceWorker' in navigator)) return; const had = !!navigator.serviceWorker.controller; let done = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (V.apply && had && !done) { done = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => {
    lastCheck = now(); const ready = w => { if (!w || !navigator.serviceWorker.controller) return; V.update = true; if (!$('#sheet').open && V.tab === 'heute') render(); };
    if (r.waiting) { if (!S.cur) return A.update(); ready(r.waiting); }
    r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') ready(w); }); });
  }).catch(() => {});
}
(async () => {
  initSheet(); bindCharts(document); const l = await load(); S = l.s; S.whoop = C.pruneWhoop(S.whoop, today());
  if (S.cur) { S.cur.items ||= []; S.cur.act ??= null; S.cur.items.forEach(it => (it.sets || []).forEach(s => { s.done ??= s.r != null; })); if (S.cur.start && !S.cur.edit) V.tab = 'session'; }
  try { V.fach = localStorage.getItem(FACH); } catch {} V.install = navigator.standalone === false; if (l.from !== 'neu') save(S); render(true);
  if (S.cur?.start && V.tab === 'session') { keepAwake(true); if (S.cur.iv) openInterval(S.cur.iv); }
  if (l.from === 'spiegel') toast('Deine Daten sind aus der Zweitkopie zurück.'); if (l.from === 'v1') toast('Deine alten Einträge sind übernommen.');
  try { V.persist = await navigator.storage?.persisted?.() || (matchMedia('(display-mode: standalone)').matches && await navigator.storage?.persist?.()) || false; } catch {}
  setInterval(tick, 250); initWorker(); sync();
})();

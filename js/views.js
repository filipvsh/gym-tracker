// Ansichten: bekommen den Speicher S und den Ansichtszustand V, geben HTML zurück. Keine Seiteneffekte.
import { esc, icon } from './ui.js';
import { info, machine, MACHINE, GROUPS, LIB } from './exercises.js';
import { TESTS } from './plan.js';
import { abiPoints, abiNext, ABI } from './abi.js';
import * as C from './calc.js';
import { line, stack, hbars, profil } from './charts.js';

const { fmtNum: n, fmtTime: t, fmtDate: dt } = C;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const day = d => WD[C.parseIso(d).getDay()] + ', ' + dt(d);
export const RPE = [[3, 'Locker', 'könnte ewig'], [5, 'Normal', 'gut gearbeitet'], [7, 'Hart', 'ordentlich'], [9, 'Sehr hart', 'kaum mehr drin'], [10, 'Alles', 'leer']];
const FEEL = [['Bock', 'voll da'], ['Okay', 'normal'], ['Platt', 'müde']];
const btn = (a, text, cls = '', data = '') => `<button class="btn ${cls}" data-a="${a}" ${data}>${text}</button>`;
const chip = (a, text, on, data = '') => `<button class="chip ${on ? 'an' : ''}" data-a="${a}" aria-pressed="${!!on}" ${data}>${text}</button>`;
const kachel = (v, l) => `<div class="kachel"><div class="gross">${v}</div><div class="xs dim">${l}</div></div>`;

export const TABS = [['heute', 'Heute', icon.berg], ['verlauf', 'Verlauf', icon.liste], ['form', 'Form', icon.form], ['ziele', 'Ziele', icon.ziel], ['mehr', 'Mehr', icon.mehr]];
export const nav = tab => TABS.map(([id, l, i]) => `<button data-a="tab" data-t="${id}" class="${tab === id ? 'an' : ''}" ${tab === id ? 'aria-current="page"' : ''}>${i}${l}</button>`).join('');
export const feelToday = (S, today) => S.feel && S.feel.date === today ? S.feel.v : null;
export const ready = (S, today) => C.readiness({ whoop: S.whoop.days[today], feel: feelToday(S, today), log: S.log, today });

/* ---------- Heute ---------- */
export function heute(S, V) {
  const today = V.today, ws = C.weeks(S.log, today, 12), w = ws[11], c = C.climb(S.log), wt = S.whoop.days[today], feel = feelToday(S, today), r = ready(S, today), rec = C.recommend(S.plan, S.log, today, r);
  const from = c.prev ? c.prev[1] : 0, pct = Math.max(2, Math.round((c.alt - from) / (c.next[1] - from) * 100)), mon = C.weekStart(today), s0 = S.plan.sessions.find(s => s.id === rec?.id) || S.plan.sessions[0];
  const shin = C.shinState(S.shin, today), shinToday = S.shin.find(x => x.date === today);
  const tage = Array.from({ length: 7 }, (_, i) => { const d = C.addDays(mon, i), p = S.log.filter(l => l.date === d).map(C.sessionParts).reduce((a, x) => ({ kraft: a.kraft + x.kraft, explosiv: a.explosiv + x.explosiv, cardio: a.cardio + x.cardio }), { kraft: 0, explosiv: 0, cardio: 0 }); const sum = p.kraft + p.explosiv + p.cardio, a = sum ? p.kraft / sum * 100 : 0, b = sum ? a + p.explosiv / sum * 100 : 0;
    return `<div class="${d === today ? 'heute' : ''}"><i ${sum ? `style="background:linear-gradient(0deg,var(--glut) 0 ${a}%,var(--gold) ${a}% ${b}%,var(--eis) ${b}% 100%)"` : ''} role="img" aria-label="${day(d)}: ${sum ? Math.round(sum) + ' Höhenmeter' : 'nichts eingetragen'}"></i>${WD[(i + 1) % 7]}</div>`; }).join('');
  return `<header class="himmel"><div class="oben"><h1>Diese Woche</h1><span class="dim sm">${day(today)}</span></div><div class="zahlen">${[[w.count, w.count === 1 ? 'Session' : 'Sessions'], [w.sets, w.sets === 1 ? 'harter Satz' : 'harte Sätze'], [w.min, 'Min Ausdauer']].map(([v, l]) => `<div><div class="gross num">${n(v, 0)}</div><div class="xs dim">${l}</div></div>`).join('')}</div>${S.log.length ? profil(ws) : ''}</header>
<div class="gipfel"><div><div class="sm dim num">${n(w.hm, 0)} Höhenmeter diese Woche, noch ${n(c.next[1] - c.alt, 0)} bis ${c.next[0]}${c.round ? ` (${c.round + 1}. Runde)` : ''}</div><div class="balken"><i style="width:${pct}%"></i></div></div><button class="rund dim" data-a="hm-info" aria-label="Was sind die Höhenmeter?">?</button></div>
${V.update ? `<div class="hinweis"><div class="w"><b>Neue Version ist da</b><div class="sm dim">Deine Daten bleiben, wie sie sind.</div></div>${btn('update', 'Laden', 'klein haupt')}</div>` : ''}
${V.install ? `<div class="hinweis"><div class="w"><b>Leg die App erst auf den Home-Bildschirm</b><div class="sm dim">Teilen-Knopf, dann „Zum Home-Bildschirm“. Trag erst dort ein, denn Safari und die App speichern getrennt.</div></div></div>` : ''}
${V.inbox.length ? `<div class="hinweis"><div class="w"><b>${V.inbox.length} neue ${V.inbox.length === 1 ? 'Einheit' : 'Einheiten'} von Garmin</b><div class="sm dim">Schau kurz drüber und übernimm sie.</div></div>${btn('inbox', 'Ansehen', 'klein')}</div>` : ''}
${S.cur ? `<div class="karte start"><p class="dim sm">${S.cur.edit ? 'Du bearbeitest gerade' : 'Läuft gerade'}</p><h3>${esc(S.cur.name)}</h3>${btn('weiter', 'Weitermachen', 'haupt voll')}</div>` : `
<h2>Wie fühlst du dich?</h2><div class="drei">${FEEL.map(([f, s]) => `<button class="wahl ${feel === f ? 'an' : ''}" data-a="feel" data-v="${f}" aria-pressed="${feel === f}">${f}<small>${s}</small></button>`).join('')}</div>
${wt && wt.rec != null ? `<div class="karte reihe"><span class="punkt ${wt.rec >= 67 ? 'gruen' : wt.rec < 34 ? 'rot' : 'gelb'}"></span><div class="w"><b>${Math.round(wt.rec)} % erholt</b><div class="sm dim">${[wt.sleep ? 'Schlaf ' + Math.floor(wt.sleep / 60) + ':' + C.pad(Math.round(wt.sleep) % 60) + ' h' : '', wt.hrv ? 'HRV ' + n(wt.hrv, 0) + ' ms' : '', wt.rhr ? 'Ruhepuls ' + n(wt.rhr, 0) : ''].filter(Boolean).join(' · ')}</div></div></div>` : ''}
${s0 ? `<div class="karte start"><p class="dim sm">${r.known && r.lvl === 2 ? 'Heute darfst du angreifen' : 'Mein Vorschlag für heute'}</p><h3>${esc(s0.name)}</h3><p class="mt">${esc(rec?.why || s0.desc || '')} ${r.soft ? 'Nimm heute Gewichte, die sich gut anfühlen.' : ''}</p>${btn('start', 'Los geht’s', 'haupt voll', `data-id="${esc(s0.id)}"`)}</div>` : ''}
<h2>Oder das hier</h2><div class="liste">${S.plan.sessions.filter(s => s !== s0).map(s => { const l = S.log.filter(x => x.sid === s.id).pop(); return `<button data-a="start" data-id="${esc(s.id)}"><div class="w"><b>${esc(s.name)}</b><div class="sm dim">${esc(s.desc || '')}${l ? ` Zuletzt ${dt(l.date)}` : ''}</div></div><span class="pfeil">${icon.rechts}</span></button>`; }).join('')}
<button data-a="nachtrag"><div class="w"><b>Etwas nachtragen</b><div class="sm dim">Ein Training von einem anderen Tag</div></div><span class="pfeil">${icon.plus}</span></button></div>`}
<h2>Deine Woche</h2><div class="woche">${tage}</div>
${S.shinMode !== 'frei' || S.shin.length ? `<h2>Schienbein</h2><button class="karte reihe" style="width:100%" data-a="shin"><span class="punkt ${shin ? shin.lvl : ''}"></span><div class="w"><b>${shinToday ? `Heute ${shinToday.p} von 10` : 'Wie ist es heute?'}</b><div class="sm dim">${shin ? shin.text : 'Ein Tipp am Tag reicht. So siehst du, ob es besser wird.'}</div></div><span class="pfeil">${icon.rechts}</span></button>` : ''}`;
}

/* ---------- Session ---------- */
const lastText = (S, name, cur) => { const l = C.lastOf(S.log.filter(x => x.id !== cur.id), name, cur.date); if (!l) return ''; const inf = info(name, S.custom), it = l.it; return `Letztes Mal (${dt(l.date)}): ` + (it.kind === 'cardio' ? [it.m ? n(it.m, 0) + ' m' : '', it.sec ? t(it.sec) : ''].filter(Boolean).join(' in ') : compact(it, inf)); };
// „80 kg × 5, 5, 4“ statt jeder Satz einzeln
export function compact(it, inf) {
  const out = []; let w; C.working(it).forEach(s => { if (out.length && w === (s.w || 0)) out[out.length - 1].push(n(s.r)); else { w = s.w || 0; out.push([(w ? n(w, 2) + ' kg × ' : '') + n(s.r)]); } });
  return out.map(x => x.join(', ')).join(' · ') + (inf.u === 'Sek' ? ' s' : inf.u === 'm' ? ' m' : '');
}
export const activeSet = it => { if (it.editSet != null && it.sets[it.editSet]) return it.editSet; const i = it.sets.findIndex(s => !s.done); return i; };
const step = (f, label, v, d) => `<div><label for="in-${f}">${label}</label><div class="z"><button data-a="step" data-f="${f}" data-d="${-d}" aria-label="${label} weniger">−</button><input id="in-${f}" data-in="${f}" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${v == null ? '' : n(v, 2).replace(/\./g, '')}" placeholder="0"><button data-a="step" data-f="${f}" data-d="${d}" aria-label="${label} mehr">+</button></div></div>`;

function kraftItem(S, cur, it, i, sug) {
  const inf = info(it.name, S.custom), a = activeSet(it), s = it.sets[a], work = it.sets.filter(x => x.t !== 'w'), nr = k => it.sets.slice(0, k + 1).filter(x => x.t !== 'w').length, u = inf.u === 'Sek' ? 'Sekunden' : inf.u === 'm' ? 'Meter' : 'Wdh';
  return `${it.reps ? `<p class="sm dim">Plan: ${work.length} × ${esc(it.reps)}${inf.u === 'Sek' ? ' s' : inf.u === 'm' ? ' m' : ''}</p>` : ''}<p class="sm dim">${esc(lastText(S, it.name, cur))}</p>${sug && !cur.edit ? `<p class="sm mt">${esc(sug.text)}</p>` : ''}
<div class="saetze">${it.sets.map((x, k) => x.done && k !== a ? `<button class="satz fertig" data-a="set-edit" data-i="${i}" data-k="${k}"><span class="nr">${x.t === 'w' ? 'A' : nr(k)}</span><span class="w num">${C.setText(x, inf)}${x.t === 'w' ? ' <span class="dim sm">Aufwärmen</span>' : ''}</span><span class="dim sm">ändern</span></button>` : '').join('')}</div>
${s ? `<p class="mt"><b>${s.t === 'w' ? 'Aufwärmsatz' : `Satz ${nr(a)} von ${work.length}`}</b></p><div class="regler">${step('w', inf.bw ? 'kg extra' : 'kg', s.w, inf.step)}${step('r', u, s.r, inf.u === 'Wdh' ? 1 : 5)}</div>
${btn('set-done', it.editSet != null ? 'Übernehmen' : 'Satz fertig', 'haupt voll fertig-btn', `data-i="${i}"`)}` : `<p class="mt">Alle Sätze geschafft.</p>`}
<div class="links">${it.editSet != null ? `<button data-a="set-del" data-i="${i}">Satz löschen</button><button data-a="set-cancel" data-i="${i}">Abbrechen</button>` : `<button data-a="set-add" data-i="${i}">Satz dazu</button>${s && s.t !== 'w' && s.w > inf.step * 4 && !it.sets.some(x => x.t === 'w') && !it.sets.some(x => x.done) ? `<button data-a="warmup" data-i="${i}">Aufwärmsätze</button>` : ''}${s && it.sets.length > 1 ? `<button data-a="set-skip" data-i="${i}">Satz weglassen</button>` : ''}<button data-a="ex-info" data-n="${esc(it.name)}">Verlauf</button><button data-a="ex-del" data-i="${i}">Entfernen</button>`}</div>`;
}
function cardioItem(S, cur, it, i) {
  const mc = machine(it.name), m = it.sec != null ? Math.floor(it.sec / 60) : '', sec = it.sec != null ? C.pad(Math.round(it.sec) % 60) : '';
  return `${it.reps ? `<p class="mt"><b>${esc(it.reps)}</b></p>` : ''}<p class="sm dim">${esc(lastText(S, it.name, cur))}</p>
${it.t0 ? `<div class="uhr num" data-uhr="${it.t0}">0:00</div>${btn('watch-stop', 'Stopp und eintragen', 'haupt voll', `data-i="${i}"`)}` : `<div class="btns">${btn('watch', 'Stoppuhr', 'klein', `data-i="${i}"`)}${!it.reps || C.parseIv(it.reps) ? btn('intervall', 'Intervalle', 'klein', `data-i="${i}"`) : ''}</div>`}
<div class="felder"><label class="feld"><span>Minuten</span><input data-c="min" data-i="${i}" inputmode="numeric" autocomplete="off" value="${m}" placeholder="0"></label><label class="feld"><span>Sekunden</span><input data-c="s" data-i="${i}" inputmode="numeric" autocomplete="off" value="${sec}" placeholder="00"></label>
<label class="feld"><span>Meter</span><input data-c="m" data-i="${i}" inputmode="decimal" autocomplete="off" value="${it.m ?? ''}" placeholder="z. B. 2000"></label><label class="feld"><span>Puls im Schnitt</span><input data-c="hr" data-i="${i}" inputmode="numeric" autocomplete="off" value="${it.hr ?? ''}" placeholder="vom Gurt oder WHOOP"></label>
<label class="feld ganz"><span>Notiz</span><input data-c="note" data-i="${i}" autocomplete="off" value="${esc(it.note || '')}" placeholder="z. B. 6 Runden, letzte am schnellsten"></label></div>
<p class="sm mt num" data-pace="${i}">${esc(C.paceText(it.sec, it.m, mc))}</p><div class="links"><button data-a="ex-info" data-n="${esc(it.name)}">Verlauf</button><button data-a="ex-del" data-i="${i}">Entfernen</button></div>`;
}
export const itemDone = it => it.kind === 'cardio' ? !!(it.sec || it.m) : it.sets.some(s => s.done && s.t !== 'w');
export function session(S, V) {
  const cur = S.cur, plan = S.plan.sessions.find(s => s.id === cur.sid), blocks = plan ? plan.blocks : [{ title: 'Übungen', options: [] }], shown = new Set();
  const card = (it, i) => {
    shown.add(i); const open = cur.act === i, inf = info(it.name, S.custom), done = itemDone(it), sum = it.kind === 'cardio' ? [it.m ? n(it.m, 0) + ' m' : '', it.sec ? t(it.sec) : ''].filter(Boolean).join(' in ') : compact({ sets: it.sets.filter(s => s.done) }, inf);
    return `<div class="ueb"><button class="top" data-a="open" data-i="${i}" aria-expanded="${open}"><span class="w"><span class="name">${esc(it.name)}</span>${!open ? `<span class="sm dim num" style="display:block">${done ? esc(sum) : 'Noch offen'}</span>` : ''}</span>${done ? `<span class="haken an">${icon.haken}</span>` : ''}</button>${open ? `<div class="innen">${it.kind === 'cardio' ? cardioItem(S, cur, it, i) : kraftItem(S, cur, it, i, V.sug[it.name])}</div>` : ''}</div>`;
  };
  const blockHtml = blocks.map((b, bi) => {
    const mine = cur.items.map((it, i) => [it, i]).filter(([it]) => it.block === bi), names = cur.items.map(x => x.name);
    const all = b.options.filter(o => C.allowed(o.name, S.shinMode, S.custom)), opts = all.filter(o => !names.includes(o.name)), hidden = b.options.length - all.length, openB = !mine.length || V.blockOpen === bi;
    return `<section class="block"><h2>${esc(b.title)}</h2>${openB && b.hint ? `<p class="sm dim mt">${esc(b.hint)}</p>` : ''}${mine.map(([it, i]) => card(it, i)).join('')}
<div class="chips">${openB ? opts.map(o => chip('add', esc(o.name), false, `data-b="${bi}" data-n="${esc(o.name)}"`)).join('') + `<button class="chip leer" data-a="pick" data-b="${bi}">Andere Übung</button>` : `<button class="chip leer" data-a="block" data-b="${bi}">Noch eine Übung</button>`}</div>${openB && hidden && S.shinMode !== 'frei' ? `<p class="xs dim mt">${hidden} ${hidden === 1 ? 'Übung mit Aufprall ist' : 'Übungen mit Aufprall sind'} wegen des Schienbeins ausgeblendet.</p>` : ''}</section>`;
  }).join('');
  const rest = cur.items.map((it, i) => [it, i]).filter(([, i]) => !shown.has(i));
  return `<header class="kopf"><button class="rund" data-a="klein" aria-label="Zurück zur Übersicht, die Session läuft weiter">${icon.runter}</button><div class="w"><h1>${esc(cur.name)}</h1><div class="xs dim num">${cur.start ? `<span data-dauer="${cur.start}">0:00</span>` : ''}${cur.start ? '' : day(cur.date)}</div></div>${btn('finish', cur.edit ? 'Speichern' : 'Beenden', 'klein haupt')}</header>
${blockHtml}${rest.length ? `<section class="block"><h2>Dazu genommen</h2>${rest.map(([it, i]) => card(it, i)).join('')}</section>` : ''}
<div class="btns mt2">${btn('discard', cur.edit ? 'Änderungen verwerfen' : 'Session verwerfen', 'leer klein')}</div>`;
}
export function finishSheet(S, V) {
  const c = S.cur, sets = c.items.reduce((a, it) => a + (it.sets || []).filter(s => s.done && s.t !== 'w').length, 0), min = c.min ?? V.min;
  return `<p class="dim">${sets} ${sets === 1 ? 'Satz' : 'Sätze'} abgehakt${c.items.some(i => i.kind === 'cardio' && i.sec) ? ', dazu Ausdauer' : ''}. Nur abgehakte Sätze zählen.</p>
<p class="mt2"><b>Wie anstrengend war’s?</b></p><div class="drei">${RPE.map(([v, l, s]) => `<button class="wahl ${c.rpe === v ? 'an' : ''}" data-a="rpe" data-v="${v}" aria-pressed="${c.rpe === v}">${l}<small>${s}</small></button>`).join('')}</div>
<div class="felder"><label class="feld"><span>Dauer in Minuten</span><input id="f-min" inputmode="numeric" autocomplete="off" value="${min ?? ''}" placeholder="z. B. 60"></label><label class="feld"><span>Datum</span><input id="f-date" type="date" value="${c.date}" max="${V.today}"></label>
<label class="feld ganz"><span>Notiz</span><textarea id="f-note" placeholder="Was lief gut, was willst du nächstes Mal probieren?">${esc(c.note || '')}</textarea></label></div><div class="btns">${btn('save-session', 'Speichern', 'haupt')}</div>`;
}
export function doneSheet(S, l, recs) {
  const p = C.sessionParts(l), c = C.climb(S.log);
  return `<div class="kacheln">${kachel(`+${n(p.hm, 0)}`, 'Höhenmeter')}${p.sets ? kachel(p.sets, 'harte Sätze') : ''}${p.min ? kachel(n(p.min, 0), 'Min Ausdauer') : ''}${p.vol ? kachel(`${n(p.vol / 1000, 1)}<small> t</small>`, 'bewegt') : ''}</div>
${recs.length ? `<h2>Neue Bestwerte</h2>${recs.map(r => `<div class="rekord">${icon.stern}<div><b>${esc(r.name)}</b><div class="sm dim num">${esc(r.text)}</div></div></div>`).join('')}` : ''}
<p class="mt2">Noch ${n(c.next[1] - c.alt, 0)} m bis ${c.next[0]}.</p><div class="btns">${btn('sheet-zu', 'Fertig', 'haupt')}</div>`;
}
export function pickSheet(S, q, kind) {
  const all = [...S.custom.map(c => ({ ...c, own: true })), ...LIB].filter((x, i, a) => a.findIndex(y => y.name.toLowerCase() === x.name.toLowerCase()) === i), k = q.trim().toLowerCase();
  const hit = all.filter(x => (kind === 'alle' || x.kind === kind) && (!k || x.name.toLowerCase().includes(k))), exact = all.some(x => x.name.toLowerCase() === k);
  return `${k && !exact ? `<button class="btn voll mt" data-a="own" data-n="${esc(q.trim())}">„${esc(q.trim())}“ als eigene Übung anlegen</button>` : ''}<div class="liste">${hit.slice(0, 60).map(x => { const no = !C.allowed(x.name, S.shinMode, S.custom); return `<button data-a="add" data-n="${esc(x.name)}"><div class="w"><b>${esc(x.name)}</b><div class="xs dim">${esc(x.kind === 'cardio' ? 'Ausdauer' : (x.main || []).join(', ') || 'Eigene Übung')}${no ? ' · belastet das Schienbein' : ''}</div></div></button>`; }).join('') || '<div class="dim">Nichts gefunden.</div>'}</div>`;
}
export const ownSheet = name => `<label class="feld"><span>Name</span><input id="o-name" autocomplete="off" maxlength="60" value="${esc(name)}"></label><p class="mt2"><b>Art</b></p><div class="drei" data-one="kind">${[['kraft', 'Kraft'], ['explosiv', 'Explosiv'], ['cardio', 'Ausdauer']].map(([v, l], i) => `<button class="wahl ${i ? '' : 'an'}" data-a="one" data-v="${v}">${l}</button>`).join('')}</div>
<p class="mt2"><b>Welche Muskeln?</b> <span class="dim sm">darf leer bleiben</span></p><div class="chips" data-many="main">${GROUPS.map(g => `<button class="chip" data-a="many" data-v="${g}" aria-pressed="false">${g}</button>`).join('')}</div>
<p class="mt2"><b>Schienbein</b></p><div class="chips" data-many="imp"><button class="chip" data-a="many" data-v="sprung" aria-pressed="false">Hat Sprünge oder Laufen drin</button></div><div class="btns">${btn('own-save', 'Anlegen und nehmen', 'haupt')}</div>`;

/* ---------- Verlauf ---------- */
export function verlauf(S, V) {
  const log = [...S.log].reverse(), list = log.slice(0, V.more); let m = '';
  const rows = list.map(l => { const [y, mm] = l.date.split('-'), h = MON[+mm - 1] + ' ' + y, p = C.sessionParts(l), head = h !== m ? `${m ? '</div>' : ''}<h2>${h}</h2><div class="liste">` : ''; m = h;
    return `${head}<button data-a="log" data-id="${esc(l.id)}"><div class="w"><b>${esc(l.name)}</b><div class="sm dim">${day(l.date)} · ${esc(l.items.map(i => i.name).slice(0, 3).join(', '))}${l.items.length > 3 ? ` +${l.items.length - 3}` : ''}</div></div><span class="num sm">${n(p.hm, 0)} Hm</span></button>`; }).join('');
  return `<div class="seite"><h1>Verlauf</h1>${log.length ? `<p class="dim mt">${log.length} ${log.length === 1 ? 'Session' : 'Sessions'} seit ${dt(S.log[0].date)}${S.log[0].date.slice(0, 4)}</p>${rows}</div>${log.length > V.more ? `<div class="btns">${btn('more', 'Ältere zeigen')}</div>` : ''}` : `<div class="karte leer mt2"><b>Hier sammelt sich alles, was du machst.</b><p class="dim mt">Starte auf „Heute“ eine Session oder trag das letzte Training nach.</p><div class="btns">${btn('nachtrag', 'Etwas nachtragen')}</div></div>`}</div>`;
}
export function logSheet(S, l) {
  const p = C.sessionParts(l), w = C.whoopFor(S.whoop, l), r = RPE.find(x => x[0] === l.rpe);
  return `<p class="dim">${day(l.date)}${l.min ? ` · ${n(l.min, 0)} min` : ''}${r ? ` · ${r[1]}` : ''}${l.feel ? ` · Gefühl: ${esc(l.feel)}` : ''}</p><div class="kacheln">${kachel(n(p.hm, 0), 'Höhenmeter')}${p.sets ? kachel(p.sets, 'harte Sätze') : ''}${p.vol ? kachel(`${n(p.vol / 1000, 1)}<small> t</small>`, 'bewegt') : ''}${p.min ? kachel(n(p.min, 0), 'Min Ausdauer') : ''}</div>
${l.hr ? `<p class="sm mt2">Puls im Schnitt ${n(l.hr, 0)}${l.hrMax ? `, höchstens ${n(l.hrMax, 0)}` : ''}</p>` : ''}${w ? `<p class="sm mt2">WHOOP: ${[w.name ? esc(w.name) : '', w.strain ? 'Belastung ' + n(w.strain) : '', w.hr ? 'Puls ' + n(w.hr, 0) : '', w.hrMax ? 'höchstens ' + n(w.hrMax, 0) : ''].filter(Boolean).join(' · ')}</p>` : ''}
<div class="liste">${l.items.map(it => `<button data-a="ex-info" data-n="${esc(it.name)}"><div class="w"><b>${esc(it.name)}</b><div class="sm dim num">${it.kind === 'cardio' ? esc([[it.m ? n(it.m, 0) + ' m' : '', it.sec ? t(it.sec) : ''].filter(Boolean).join(' in '), C.paceText(it.sec, it.m, machine(it.name)), it.hr ? 'Puls ' + it.hr : '', it.note || ''].filter(Boolean).join(' · ')) : esc(compact(it, info(it.name, S.custom)))}</div></div></button>`).join('')}</div>
${l.note ? `<p class="mt2" style="white-space:pre-wrap">${esc(l.note)}</p>` : ''}<div class="btns">${btn('log-edit', 'Bearbeiten', '', `data-id="${esc(l.id)}"`)}${btn('log-del', 'Löschen', 'weg', `data-id="${esc(l.id)}"`)}</div>`;
}
const MODE = { kg: ['Geschätztes Maximum', v => n(v, 1) + ' kg'], last: ['Gewicht', v => n(v, 1) + ' kg'], m: ['Strecke', v => n(v, 0) + ' m'], Sek: ['Zeit', v => t(v)], wdh: ['Wiederholungen', v => n(v, 0)] };
// Nur der gewählte Zeitraum. Liegt darin nichts, lieber alles zeigen als ein leeres Bild.
const since = (pts, from) => { const p = from ? pts.filter(x => x.date >= from) : pts; return p.length ? p : pts; };
export function kraftChart(S, name, from) {
  const h = C.history(S.log, name, S.custom), md = MODE[h.mode]; if (!h.points.length) return '<p class="dim">Noch keine Sätze gespeichert.</p>';
  const inf = info(name, S.custom), f = md[1], best = h.points.reduce((a, b) => b.v > a.v ? b : a);
  return `<div class="kacheln">${kachel(f(best.v), h.mode === 'kg' ? 'bestes Maximum' : 'Bestwert')}${kachel(f(h.points[h.points.length - 1].v), 'zuletzt')}${kachel(h.points.length, h.points.length === 1 ? 'Training' : 'Trainings')}</div>${line({ pts: since(h.points, from).map(p => ({ ...p, tip: `${f(p.v)}${h.mode === 'kg' ? ` (${C.setText(p.s, inf)})` : ''}` })), fmt: (v, ax) => ax ? (h.mode === 'Sek' ? t(v) : n(v, 1)) : f(v), time: h.mode === 'Sek', label: `${md[0]} bei ${name}`, color: inf.kind === 'explosiv' ? 'var(--gold)' : 'var(--glut)' })}${h.mode === 'kg' ? '<p class="xs dim">Geschätzt aus deinem besten Satz bis 12 Wiederholungen.</p>' : ''}`;
}
const PER = { row: 500, ski: 500, run: 1000, walkrun: 1000, swim: 100 };
export function cardioChart(S, mc, from) {
  const pts = []; S.log.forEach(l => l.items.forEach(it => { if (it.kind === 'cardio' && machine(it.name) === mc && it.sec && it.m >= 100) pts.push({ date: l.date, v: PER[mc] ? it.sec / it.m * PER[mc] : it.m / it.sec * 3.6, tip: `${C.paceText(it.sec, it.m, mc)}, ${n(it.m, 0)} m in ${t(it.sec)}` }); }));
  if (!pts.length) return '<p class="dim mt">Trag Strecke und Zeit ein, dann siehst du hier dein Tempo.</p>';
  return line({ pts: since(pts, from), fmt: v => PER[mc] ? t(v) : n(v, 1), time: !!PER[mc], low: !!PER[mc], color: 'var(--eis)', label: 'Tempo ' + MACHINE[mc] }) + `<p class="xs dim">${PER[mc] ? `Zeit pro ${n(PER[mc], 0)} m. Oben ist schneller.` : 'Kilometer pro Stunde.'}</p>`;
}
export function exSheet(S, name) {
  const cardio = info(name, S.custom).kind === 'cardio' || S.log.some(l => l.items.some(i => i.name === name && i.kind === 'cardio')), all = S.log.filter(l => l.items.some(i => i.name === name)).slice(-8).reverse();
  return `${cardio ? cardioChart(S, machine(name)) : kraftChart(S, name)}${all.length ? `<h2>Letzte Male</h2><div class="liste">${all.map(l => { const it = l.items.find(i => i.name === name); return `<div><div class="w num">${it.kind === 'cardio' ? esc([it.m ? n(it.m, 0) + ' m' : '', it.sec ? t(it.sec) : ''].filter(Boolean).join(' in ')) : esc(compact(it, info(name, S.custom)))}</div><span class="dim sm">${dt(l.date)}</span></div>`; }).join('')}</div>` : ''}`;
}

/* ---------- Form ---------- */
export const usedEx = S => { const c = {}; S.log.forEach(l => l.items.forEach(it => { if (it.sets && C.working(it).length) c[it.name] = (c[it.name] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(x => x[0]); };
export const usedMc = S => { const c = {}; S.log.forEach(l => l.items.forEach(it => { if (it.kind === 'cardio' && it.sec && it.m >= 100) { const m = machine(it.name); if (m !== 'other') c[m] = (c[m] || 0) + 1; } })); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(x => x[0]); };
export function form(S, V) {
  const today = V.today, alt = S.log.length ? Math.ceil((C.daysBetween(S.log[0].date, today) + 7) / 7) + 1 : 0, ws = C.weeks(S.log, today, Math.min(V.range, Math.max(12, alt))), four = C.weeks(S.log, today, 5).slice(0, 4), now = C.weeks(S.log, today, 1)[0], avg = four.reduce((a, w) => a + w.hm, 0) / 4, st = C.streak(S.log, today);
  const ex = usedEx(S), mc = usedMc(S), e = ex.includes(V.ex) ? V.ex : ex[0], m = mc.includes(V.mc) ? V.mc : mc[0], mu = C.muscles(S.log, today, 7, S.custom), pre = C.predict5k(S.log, S.tests, today), from = C.addDays(today, -V.range * 7);
  const wd = Object.entries(S.whoop.days).filter(([d]) => d >= from && d <= today).sort((a, b) => a[0] < b[0] ? -1 : 1), wl = k => wd.filter(([, x]) => x[k] != null).map(([date, x]) => ({ date, v: x[k] }));
  const by = a => [...a].filter(x => x.date >= from).sort((x, y) => x.date < y.date ? -1 : 1), sh = by(S.shin).map(x => ({ date: x.date, v: x.p })), kg = by(S.body).map(x => ({ date: x.date, v: x.kg }));
  if (!S.log.length && !wd.length && !sh.length && !kg.length) return `<div class="seite"><h1>Form</h1><div class="karte leer mt2"><b>Nach der ersten Session geht’s los.</b><p class="dim mt">Dann siehst du hier deine Wochen, jede Übung über die Zeit, dein Tempo und die Hochrechnung auf 5 km.</p></div><div class="btns">${btn('kg', 'Körpergewicht eintragen')}</div></div>`;
  return `<div class="seite"><h1>Form</h1><div class="chips" role="group" aria-label="Zeitraum">${[[12, '12 Wochen'], [26, 'Halbes Jahr'], [52, 'Ein Jahr']].map(([v, l]) => chip('range', l, V.range === v, `data-v="${v}"`)).join('')}</div>
<h2>Deine Wochen</h2><div class="kacheln">${kachel(n(now.hm, 0), 'Hm diese Woche')}${kachel(n(avg, 0), 'Schnitt 4 Wochen')}${kachel(st, st === 1 ? 'Woche in Folge mit 2+ Sessions' : 'Wochen in Folge mit 2+ Sessions')}</div><div class="karte">${stack(ws, ['kraft', 'explosiv', 'cardio'], { kraft: 'Kraft', explosiv: 'Explosiv', cardio: 'Ausdauer' }, 'Hm')}</div>
${ex.length ? `<h2>Kraft</h2><div class="chips scroll">${ex.slice(0, 14).map(x => chip('form-ex', esc(x), x === e, `data-n="${esc(x)}"`)).join('')}</div><div class="karte">${kraftChart(S, e, from)}</div>` : ''}
${mc.length ? `<h2>Ausdauer</h2><div class="chips scroll">${mc.map(x => chip('form-mc', MACHINE[x], x === m, `data-n="${x}"`)).join('')}</div><div class="karte">${cardioChart(S, m, from)}</div>` : ''}
${pre ? `<h2>5 km, dein Stand</h2><div class="karte reihe"><div class="w"><div class="gross num" style="font-size:38px">${t(pre.v)}</div><p class="sm dim">Bester Wert aus 3 Monaten, ${pre.m === 5000 ? `gelaufen am ${dt(pre.date)}` : `hochgerechnet aus ${n(pre.m, 0)} m in ${t(pre.sec)} vom ${dt(pre.date)}`} ${pre.v <= 1200 ? 'Unter 20 Minuten!' : `Bis 20:00 fehlen ${t(pre.v - 1200)}.`}</p></div>${pts('run5k', pre.v)}</div>` : ''}
<h2>Muskeln</h2><div class="karte">${GROUPS.some(g => mu[g]) ? hbars(GROUPS.map(g => [g, mu[g]]), 'Harte Sätze der letzten 7 Tage. Mitarbeitende Muskeln zählen halb.') : '<p class="dim">In den letzten 7 Tagen waren keine Kraftsätze dabei.</p>'}</div>
${wl('rec').length ? `<h2>Erholung</h2><div class="karte">${line({ pts: wl('rec'), fmt: (v, ax) => n(v, 0) + (ax ? '' : ' %'), zero: true, label: 'Erholung in Prozent', color: 'var(--eis)' })}</div>` : ''}${wl('hrv').length ? `<h2>HRV</h2><div class="karte">${line({ pts: wl('hrv'), fmt: (v, ax) => n(v, 0) + (ax ? '' : ' ms'), label: 'HRV in Millisekunden', color: 'var(--eis)' })}</div>` : ''}${wl('sleep').length ? `<h2>Schlaf</h2><div class="karte">${line({ pts: wl('sleep').map(p => ({ date: p.date, v: p.v / 60 })), fmt: (v, ax) => n(v, 1) + (ax ? '' : ' h'), label: 'Schlaf in Stunden', color: 'var(--eis)' })}</div>` : ''}
${sh.length ? `<h2>Schienbein</h2><div class="karte">${line({ pts: sh, fmt: (v, ax) => n(v, 0) + (ax ? '' : ' von 10'), zero: true, label: 'Schmerz von 0 bis 10', color: 'var(--glut)' })}</div>` : ''}
<h2>Körpergewicht</h2>${kg.length ? `<div class="karte">${line({ pts: kg, fmt: (v, ax) => n(v, 1) + (ax ? '' : ' kg'), label: 'Körpergewicht', color: 'var(--glut)' })}</div>` : ''}<div class="btns">${btn('kg', 'Gewicht eintragen')}</div></div>`;
}
export const pts = (id, v) => { const p = abiPoints(id, v); return p == null ? '' : `<div class="punkte">${p}<small>Abi-Punkte</small></div>`; };

/* ---------- Ziele ---------- */
export function ziele(S, V) {
  const tl = TESTS.map(x => { const s = C.testSeries(x, S.tests, S.log); return { x, s, b: C.bestTest(x, s) }; }), has = tl.filter(a => a.b), rest = tl.filter(a => !a.b);
  const row = ({ x, b }) => { const tg = S.targets[x.id]; return `<button data-a="test" data-id="${x.id}"><div class="w"><b>${x.name}</b><div class="sm dim num">${b ? `Bestwert ${C.fmtTest(x, b.v)} am ${dt(b.date)}` : 'Noch kein Wert'}${tg ? ` · Ziel ${C.fmtTest(x, tg)}` : ''}</div></div>${b && ABI[x.id] ? pts(x.id, b.v) : `<span class="pfeil">${icon.rechts}</span>`}</button>`; };
  return `<div class="seite"><h1>Ziele</h1><div class="liste">${S.goals.map(g => { const x = TESTS.find(y => y.id === g.test), a = x && tl.find(y => y.x === x); return `<div><button class="kaestchen" data-a="goal" data-id="${esc(g.id)}" aria-pressed="${!!g.d}" aria-label="${esc(g.t)} erledigt"><span class="haken ${g.d ? 'an' : ''}">${g.d ? icon.haken : ''}</span></button><button class="w" data-a="goal-edit" data-id="${esc(g.id)}" style="min-height:44px"><b ${g.d ? 'style="opacity:.6;text-decoration:line-through"' : ''}>${esc(g.t)}</b>${a ? `<div class="sm dim num">${a.b ? `Bisher ${C.fmtTest(x, a.b.v)}` : 'Noch kein Wert'}</div>` : ''}</button></div>`; }).join('')}<button data-a="goal-new"><div class="w">Neues Ziel</div><span class="pfeil">${icon.plus}</span></button></div>
<h2>Tests</h2><p class="sm dim">Alle paar Wochen einen davon frisch und mit vollem Einsatz. Daneben stehen die Punkte, die es im Sport-Abi gäbe.</p>${has.length ? `<div class="liste">${has.map(row).join('')}</div>` : ''}<div class="liste">${rest.map(row).join('')}</div>
<p class="xs dim mt2">Punkte nach der Tabelle für Schüler in NRW, gültig bis Abitur 2029. Welche Disziplinen bei dir zählen, sagt dir deine Sportlehrkraft.</p></div>`;
}
export function testSheet(S, V, id) {
  const x = TESTS.find(y => y.id === id), s = C.testSeries(x, S.tests, S.log), b = C.bestTest(x, s), nx = b && abiNext(id, b.v), zeit = x.u === 'zeit', tg = S.targets[id];
  return `${x.imp && S.shinMode !== 'frei' ? '<p class="hinweis sm">Dieser Test belastet das Schienbein. Warte damit auf das Okay deines Arztes.</p>' : ''}
${s.length ? `${line({ pts: s, fmt: (v, ax) => zeit ? t(v) : ax ? n(v, 2) : C.fmtTest(x, v), time: zeit, low: x.dir < 0, target: tg || null, color: 'var(--eis)', label: x.name })}` : ''}${nx ? `<p class="sm">Für ${nx.p} Abi-Punkte brauchst du ${C.fmtTest(x, nx.v)}.</p>` : ''}
<div class="felder"><label class="feld"><span>Neuer Wert ${zeit ? '(min:sek)' : `(${x.u})`}</span><input id="t-v" autocomplete="off" inputmode="${zeit ? 'text' : 'decimal'}" placeholder="${zeit ? 'z. B. 21:30' : ''}"></label><label class="feld"><span>Datum</span><input id="t-d" type="date" value="${V.today}" max="${V.today}"></label></div><div class="btns">${btn('test-save', 'Wert speichern', 'haupt', `data-id="${id}"`)}</div>
<div class="felder"><label class="feld ganz"><span>Dein Ziel ${zeit ? '(min:sek)' : `(${x.u})`}</span><input id="t-t" autocomplete="off" inputmode="${zeit ? 'text' : 'decimal'}" value="${tg ? (zeit ? t(tg) : n(tg, 2)) : ''}"></label></div><div class="btns">${btn('target-save', 'Ziel speichern', 'leer', `data-id="${id}"`)}</div>
${S.tests.some(y => y.test === id) ? `<h2>Eingetragen</h2><div class="liste">${S.tests.filter(y => y.test === id).sort((a, c) => a.date < c.date ? 1 : -1).map(y => `<div><div class="w num"><b>${C.fmtTest(x, y.v)}</b> <span class="dim sm">${dt(y.date)}</span></div><button class="rund" data-a="test-del" data-id="${esc(y.id)}" data-t="${id}" aria-label="Wert löschen">${icon.x}</button></div>`).join('')}</div>` : ''}`;
}

/* ---------- Mehr ---------- */
export function mehr(S, V) {
  const row = (a, b, s, d = '') => `<button data-a="${a}" ${d}><div class="w"><b>${b}</b><div class="sm dim">${s}</div></div><span class="pfeil">${icon.rechts}</span></button>`;
  const sync = V.fach ? (V.syncErr ? esc(V.syncErr) : V.syncAt ? `Zuletzt ${new Date(V.syncAt).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Verbunden, noch keine Daten') : 'Noch nicht eingerichtet';
  return `<div class="seite"><h1>Mehr</h1>
<h2>Claude als Coach</h2><div class="liste">${row('coach', 'Training an Claude schicken', 'Kopiert deine letzten Wochen als Text')}${row('plan', 'Neuen Plan einfügen', S.plan.note ? esc(S.plan.note) : 'Den Text aus dem Chat hier einsetzen')}</div>
<h2>Verbindungen</h2><div class="liste">${row('fach', 'WHOOP und Garmin über den Mac', sync)}${row('datei', 'Datei einlesen', 'WHOOP-Export oder Training als FIT, TCX, GPX')}</div>
<h2>Schienbein</h2><div class="drei">${[['gesperrt', 'Schonen', 'kein Laufen'], ['aufbau', 'Aufbau', 'Geh-Lauf'], ['frei', 'Frei', 'alles']].map(([v, l, s]) => `<button class="wahl ${S.shinMode === v ? 'an' : ''}" data-a="shin-mode" data-v="${v}" aria-pressed="${S.shinMode === v}">${l}<small>${s}</small></button>`).join('')}</div><p class="sm dim mt">Danach richtet sich, welche Übungen ich dir vorschlage. Stell es erst um, wenn dein Arzt Ja gesagt hat.</p>
<h2>Pause zwischen Sätzen</h2><div class="chips">${[[0, 'Aus'], [60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00'], [240, '4:00']].map(([v, l]) => chip('rest', l, S.set.rest === v, `data-v="${v}"`)).join('')}</div><div class="chips">${chip('sound', S.set.sound ? 'Ton am Ende: an' : 'Ton am Ende: aus', S.set.sound)}</div><p class="xs dim mt">Steht dein iPhone auf lautlos, bleibt die Uhr still. Dann färbt sich nur die Leiste unten.</p>
<h2>Deine Daten</h2><div class="liste">${row('backup', 'Sicherung speichern', S.exp.backup ? `Zuletzt ${dt(S.exp.backup)}` : 'Als Datei in iCloud oder an dich selbst')}${row('restore', 'Sicherung einspielen', 'Führt zusammen, löscht nichts')}</div>
<p class="xs dim mt2">Alles liegt nur auf diesem Handy${V.fach ? ' und verschlüsselt in deinem Fach' : ''}. ${V.persist ? 'Der Speicher ist vor automatischem Aufräumen geschützt.' : 'Wenn du die App vom Home-Bildschirm löschst, sind die Daten weg. Mach ab und zu eine Sicherung.'}</p></div>`;
}
export function importSheet(list) {
  const S = { run: 'Laufen', bike: 'Rad', row: 'Rudern', ski: 'SkiErg', swim: 'Schwimmen', strength: 'Krafttraining', hike: 'Wandern' };
  return `<p class="dim">Entscheide pro Einheit. „Dazu“ hängt Zeit und Puls an die Session vom selben Tag.</p>${list.map((a, i) => `<div class="karte"><b>${esc(a.name || S[a.sport] || 'Training')}</b><div class="sm dim num">${day(a.date)} · ${[t(a.sec), a.m ? n(a.m / 1000, 2) + ' km' : '', a.hr ? 'Puls ' + n(a.hr, 0) : ''].filter(Boolean).join(' · ')}</div><div class="chips" data-imp="${i}">${[['neu', 'Eigene Session'], ...(a.same ? [['dazu', `Dazu zu ${esc(a.same)}`]] : []), ['weg', 'Überspringen']].map(([v, l]) => `<button class="chip ${a.do === v ? 'an' : ''}" data-a="imp" data-i="${i}" data-v="${v}" aria-pressed="${a.do === v}">${l}</button>`).join('')}</div></div>`).join('')}<div class="btns">${btn('imp-save', 'Übernehmen', 'haupt')}</div>`;
}

// Dateien einlesen (TCX, GPX, FIT, ZIP, WHOOP-CSV, eigene Sicherung). Ohne DOM, getestet in test/files.test.mjs
import { iso, pad } from './calc.js';

const MAX_BYTES = 60 * 1024 * 1024, MAX_ENTRIES = 200, MAX_NOTE = 300;
const NAMES = { run: 'Laufen', bike: 'Rad', row: 'Rudern', ski: 'Training', swim: 'Schwimmen', strength: 'Krafttraining', hike: 'Wandern', other: 'Training' };

const part = (o = {}) => ({ activities: [], days: {}, workouts: [], text: null, backup: false, whoop: false, skipped: 0, notes: [], ...o });
const fail = note => part({ skipped: 1, notes: [note] });

export async function readFile(name, bytes) {
  let p;
  try {
    if (!bytes?.length) p = fail('Die Datei ist leer.');
    else if (bytes.length > MAX_BYTES) p = fail('Die Datei ist zu groß (mehr als 60 MB).');
    else p = isZip(bytes) ? await readZip(bytes) : readOne(String(name ?? ''), bytes);
  } catch { p = fail('Die Datei konnte nicht gelesen werden.'); }
  return result(p);
}

function result(p) {
  const seen = new Set(), uniq = a => a.filter(x => !seen.has(x.id) && seen.add(x.id));
  const activities = uniq(p.activities), workouts = uniq(p.workouts);
  const kind = p.backup ? 'backup' : p.whoop && (workouts.length || Object.keys(p.days).length) ? 'whoop' : activities.length ? 'activities' : 'unknown';
  const notes = [...new Set(p.notes)];
  if (kind === 'unknown' && !notes.length) notes.push('Keine Trainingsdaten gefunden.');
  return { kind, activities, days: p.days, workouts, ...(p.text != null ? { text: p.text } : {}), skipped: p.skipped, ...(notes.length ? { note: notes.join(' ').slice(0, MAX_NOTE) } : {}) };
}

// Erkennung am Inhalt, die Endung spielt keine Rolle
const isZip = b => b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);
const isFit = b => b.length >= 12 && (b[0] === 12 || b[0] === 14) && b[8] === 0x2e && b[9] === 0x46 && b[10] === 0x49 && b[11] === 0x54;

function readOne(name, bytes) {
  if (isFit(bytes)) return readFit(bytes);
  const enc = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(enc).decode(bytes), head = text.slice(0, 4000).trimStart();
  if (head.includes('\0')) return fail('Unbekanntes Dateiformat.');
  if (head.startsWith('{') || head.startsWith('[')) return readJson(text);
  if (head.startsWith('<')) {
    const root = parseXml(text);
    if (findAll(root, 'trainingcenterdatabase').length) return readTcx(root);
    if (findAll(root, 'gpx').length) return readGpx(root);
    return fail('XML-Datei, aber weder TCX noch GPX.');
  }
  return readCsv(name, text);
}

function readJson(text) {
  try { const o = JSON.parse(text); if (o && Array.isArray(o.log)) return part({ backup: true, text }); } catch { return fail('Die JSON-Datei ist beschädigt.'); }
  return fail('JSON-Datei, aber keine Sicherung dieser App.');
}

/* ---------- Aktivität ---------- */
const bpm = v => { const n = Number(v); return n >= 20 && n <= 250 ? n : null; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const top = a => a.reduce((m, x) => m == null || x > m ? x : m, null);
const rnd = v => v == null || !Number.isFinite(v) ? null : Math.round(v);

function activity(startMs, sport, sec, m, hr, hrMax, erg = false) {
  const d = new Date(startMs), s = rnd(sec);
  if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() < 1990 || d.getUTCFullYear() > 2200 || !(s > 0)) return null;
  const start = d.toISOString();
  return { id: `f-${start.slice(0, 16)}-${s}`, src: 'datei', date: iso(d), start, sport, name: erg ? 'SkiErg' : NAMES[sport], sec: s, m: m > 0 ? rnd(m) : null, hr: rnd(hr), hrMax: rnd(hrMax) };
}
const collect = (p, a) => { if (a) p.activities.push(a); else p.skipped++; };

const SPORTS = [['ski', /ski/], ['run', /run|lauf|jog/], ['bike', /bik|cycl|rad|ride/], ['row', /row|ruder/], ['swim', /swim|schwimm/], ['strength', /strength|kraft|weight/], ['hike', /hik|walk|wander/]];
const isErg = s => /ski[\s_-]?erg/i.test(s);
const sportOf = s => isErg(s) ? 'ski' : SPORTS.find(([, re]) => re.test(String(s).toLowerCase()))?.[0] || 'other';

/* ---------- XML ---------- */
// Kleiner, gutmütiger Tag-Leser: Namensraum-Präfixe fallen weg, offene Tags am Ende sind erlaubt
function parseXml(text) {
  const root = { n: '', a: '', c: [], t: '' }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)([^\s/<>]+)((?:[^<>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
  for (let m; (m = re.exec(text));) {
    const cur = stack[stack.length - 1];
    if (m[1] != null || m[5] != null) { cur.t += m[1] ?? m[5]; continue; }
    if (!m[3]) continue;
    const n = m[3].slice(m[3].indexOf(':') + 1).toLowerCase();
    if (m[2]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].n === n) { stack.length = i; break; } continue; }
    const node = { n, a: m[4], c: [], t: '' };
    cur.c.push(node);
    if (!m[4].endsWith('/') && stack.length < 64) stack.push(node);
  }
  return root;
}
function findAll(node, name, out = []) { for (const c of node.c) { if (c.n === name) out.push(c); else findAll(c, name, out); } return out; }
const child = (node, name) => node?.c.find(c => c.n === name);
const txt = (node, name) => child(node, name)?.t.trim() ?? '';
const attr = (node, name) => node.a.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find(x => x != null) ?? null;
const float = s => s === '' || s == null ? null : Number.isFinite(+s) ? +s : null;
const times = points => points.map(t => Date.parse(txt(t, 'time'))).filter(Number.isFinite);
const span = t => t.length > 1 ? (t[t.length - 1] - t[0]) / 1000 : null;

function readTcx(root) {
  const p = part(), list = findAll(root, 'activity');
  for (const a of list) {
    const laps = a.c.filter(c => c.n === 'lap'), points = findAll(a, 'trackpoint'), t = times(points);
    const lapVal = (l, k) => bpm(txt(child(l, k), 'value'));
    let sec = 0, m = 0, weighted = 0, weight = 0, dist = false;
    for (const l of laps) {
      const s = float(txt(l, 'totaltimeseconds')) || 0, d = float(txt(l, 'distancemeters')), h = lapVal(l, 'averageheartratebpm');
      sec += s; if (d != null) { m += d; dist = true; }
      if (h && s > 0) { weighted += h * s; weight += s; }
    }
    const hrs = points.map(x => bpm(txt(child(x, 'heartratebpm'), 'value'))).filter(Boolean);
    const last = points.map(x => float(txt(x, 'distancemeters'))).filter(x => x != null).pop();
    const start = Date.parse((laps[0] && attr(laps[0], 'StartTime')) || txt(a, 'id'));
    const info = `${attr(a, 'Sport') || ''} ${txt(a, 'notes')}`;
    collect(p, activity(Number.isFinite(start) ? start : t[0], sportOf(info), sec || span(t), dist ? m : last, weight ? weighted / weight : mean(hrs), top([...laps.map(l => lapVal(l, 'maximumheartratebpm')).filter(Boolean), ...hrs]), isErg(info)));
  }
  if (!list.length) p.notes.push('TCX-Datei ohne Aktivität.');
  return p;
}

const RAD = Math.PI / 180;
const haversine = ([la1, lo1], [la2, lo2]) => 12742000 * Math.asin(Math.min(1, Math.sqrt(Math.sin((la2 - la1) * RAD / 2) ** 2 + Math.cos(la1 * RAD) * Math.cos(la2 * RAD) * Math.sin((lo2 - lo1) * RAD / 2) ** 2)));

function readGpx(root) {
  const p = part(), tracks = findAll(root, 'trk');
  for (const trk of tracks) {
    const segs = findAll(trk, 'trkseg'), all = [], hrs = [];
    let m = 0;
    for (const seg of segs.length ? segs : [trk]) {
      let prev = null;
      for (const x of findAll(seg, 'trkpt')) {
        all.push(x);
        const h = bpm(findAll(x, 'hr')[0]?.t.trim()); if (h) hrs.push(h);
        const pos = [float(attr(x, 'lat')), float(attr(x, 'lon'))];
        if (pos[0] == null || pos[1] == null) continue;
        if (prev) m += haversine(prev, pos);
        prev = pos;
      }
    }
    const t = times(all), info = `${txt(trk, 'type')} ${txt(trk, 'name')}`;
    // Der Typ ist verlässlicher als der frei vergebene Name
    const sport = sportOf(txt(trk, 'type')) !== 'other' ? sportOf(txt(trk, 'type')) : sportOf(txt(trk, 'name'));
    collect(p, activity(t[0], isErg(info) ? 'ski' : sport, span(t), m, mean(hrs), top(hrs), isErg(info)));
  }
  if (!tracks.length) p.notes.push('GPX-Datei ohne Strecke.');
  return p;
}

/* ---------- FIT ---------- */
const FIT_EPOCH = 631065600;
const FIT_SIZE = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 10: 1, 11: 2, 12: 4, 13: 1 };
const WANTED = { 0: [0], 18: [2, 5, 6, 7, 8, 9, 16, 17, 253], 20: [3, 5, 253] };

// Liest nur, was gebraucht wird: file_id (0), session (18), record (20). Prüfsummen werden nicht geprüft.
function decodeFit(b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const files = [];
  let pos = 0, broken = false;
  while (pos + 12 <= b.length && isFit(b.subarray(pos))) {
    const head = b[pos], end = pos + head + view.getUint32(pos + 4, true), limit = Math.min(end, b.length);
    const file = { type: null, sessions: [], records: [] }, defs = [];
    files.push(file);
    let at = pos + head, last = null;
    if (end > b.length) broken = true;
    while (at < limit) {
      const h = b[at++], compressed = !!(h & 0x80);
      if (!compressed && h & 0x40) {
        if (at + 5 > limit) { broken = true; break; }
        const little = b[at + 1] === 0, global = view.getUint16(at + 2, little), n = b[at + 4];
        at += 5;
        if (at + n * 3 > limit) { broken = true; break; }
        const fields = [];
        let size = 0;
        for (let i = 0; i < n; i++, at += 3) { fields.push({ num: b[at], size: b[at + 1], base: b[at + 2] & 0x1f, off: size }); size += b[at + 1]; }
        if (h & 0x20) {
          const dev = b[at++];
          if (at + dev * 3 > limit) { broken = true; break; }
          for (let i = 0; i < dev; i++, at += 3) size += b[at + 1];
        }
        defs[h & 0x0f] = { global, little, fields, size };
        continue;
      }
      const def = defs[compressed ? (h >> 5) & 3 : h & 0x0f];
      if (!def || at + def.size > limit) { broken = true; break; }
      const v = {};
      for (const f of def.fields) {
        const want = f.num === 253 || WANTED[def.global]?.includes(f.num), len = FIT_SIZE[f.base];
        if (!want || !len || f.size < len) continue;
        const o = at + f.off, x = len === 1 ? b[o] : len === 2 ? view.getUint16(o, def.little) : view.getUint32(o, def.little);
        const invalid = f.base >= 10 && f.base <= 12 ? 0 : f.base === 1 || f.base === 3 || f.base === 5 ? 2 ** (len * 8 - 1) - 1 : 2 ** (len * 8) - 1;
        if (x !== invalid) v[f.num] = x;
      }
      if (compressed && last != null) v[253] = last + (((h & 0x1f) - (last & 0x1f) + 32) & 0x1f);
      if (v[253] != null) last = v[253];
      if (def.global === 0) file.type = v[0] ?? file.type;
      else if (def.global === 18) file.sessions.push(v);
      else if (def.global === 20) file.records.push(v);
      at += def.size;
    }
    if (broken) break;
    pos = end + 2;
  }
  return { files, broken };
}

function fitSport(sport, sub) {
  if (sub === 20) return 'strength';
  if (sub === 14) return 'row';
  if (sport === 4 && sub === 6) return 'bike';
  if (sport === 4 && sub === 1) return 'run';
  return { 1: 'run', 2: 'bike', 5: 'swim', 11: 'hike', 12: 'ski', 13: 'ski', 15: 'row', 17: 'hike' }[sport] || 'other';
}
// Werte unter 0x10000000 sind Gerätezeit ohne Datum
const fitMs = t => t != null && t >= 0x10000000 ? (t + FIT_EPOCH) * 1000 : null;
const scaled = (v, k) => v == null ? null : v / k;

function readFit(bytes) {
  const p = part(), { files, broken } = decodeFit(bytes);
  for (const f of files) {
    const hrs = f.records.map(r => bpm(r[3])).filter(Boolean);
    if (f.sessions.length) {
      const single = f.sessions.length === 1;
      for (const s of f.sessions) {
        const elapsed = scaled(s[7], 1000), sec = scaled(s[8], 1000) ?? elapsed;
        const start = fitMs(s[2]) ?? (fitMs(s[253]) != null && sec ? fitMs(s[253]) - (elapsed ?? sec) * 1000 : null);
        // Sport 12 (Langlauf) mit Untersport 25 (drinnen) ist der SkiErg
        collect(p, activity(start, fitSport(s[5], s[6]), sec, scaled(s[9], 100), bpm(s[16]) ?? (single ? mean(hrs) : null), bpm(s[17]) ?? (single ? top(hrs) : null), s[5] === 12 && s[6] === 25));
      }
    } else if (f.records.length && (f.type == null || f.type === 4)) {
      const t = f.records.map(r => fitMs(r[253])).filter(x => x != null), dist = f.records.map(r => r[5]).filter(x => x != null).pop();
      collect(p, activity(t[0], 'other', span(t), scaled(dist, 100), mean(hrs), top(hrs)));
    } else p.skipped++;
  }
  if (broken) p.notes.push('FIT-Datei ist unvollständig oder beschädigt.');
  else if (!p.activities.length) p.notes.push('FIT-Datei ohne Training.');
  return p;
}

/* ---------- ZIP ---------- */
async function inflate(data, max) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel().catch(() => {}); throw new RangeError('zu groß'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

async function readZip(b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), u16 = o => view.getUint16(o, true), u32 = o => view.getUint32(o, true);
  let eocd = -1;
  for (let i = b.length - 22; i >= 0 && i >= b.length - 65557; i--) if (u32(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return fail('Die ZIP-Datei ist unvollständig oder beschädigt.');
  const count = u16(eocd + 10), p = part(), tables = [];
  let at = u32(eocd + 16), total = 0;
  if (count > MAX_ENTRIES) { p.notes.push('ZIP hat mehr als 200 Einträge, der Rest wurde ausgelassen.'); p.skipped += count - MAX_ENTRIES; }
  for (let i = 0; i < Math.min(count, MAX_ENTRIES); i++) {
    if (at + 46 > b.length || u32(at) !== 0x02014b50) { p.notes.push('ZIP-Verzeichnis ist beschädigt.'); break; }
    const flags = u16(at + 8), method = u16(at + 10), csize = u32(at + 20), local = u32(at + 42), len = u16(at + 28);
    const path = new TextDecoder().decode(b.subarray(at + 46, at + 46 + len));
    at += 46 + len + u16(at + 30) + u16(at + 32);
    const base = path.split('/').pop();
    if (!base || path.startsWith('__MACOSX/') || base.startsWith('.')) continue;
    try {
      const data = local + 30 <= b.length && u32(local) === 0x04034b50 ? local + 30 + u16(local + 26) + u16(local + 28) : -1;
      if (flags & 1 || (method !== 0 && method !== 8) || data < 0 || data + csize > b.length) { p.skipped++; continue; }
      const raw = b.subarray(data, data + csize);
      if (method === 0 && total + raw.length > MAX_BYTES) throw new RangeError('zu groß');
      const content = method === 0 ? raw : await inflate(raw, MAX_BYTES - total);
      total += content.length;
      if (!content.length || isZip(content)) { p.skipped++; continue; }
      tables.push(readOne(base, content));
    } catch (e) {
      p.skipped++;
      if (e instanceof RangeError) { p.notes.push('ZIP entpackt ist zu groß (mehr als 60 MB).'); break; }
      p.notes.push('Ein Eintrag im ZIP ließ sich nicht entpacken.');
    }
  }
  // Tageswerte aus den Zyklen haben Vorrang vor denen aus der Schlafliste
  tables.sort((x, y) => (y.cycles ? 1 : 0) - (x.cycles ? 1 : 0));
  for (const t of tables) {
    p.activities.push(...t.activities); p.workouts.push(...t.workouts); mergeDays(p.days, t.days);
    p.skipped += t.skipped; p.notes.push(...t.notes); p.whoop ||= t.whoop;
    if (t.backup) { p.backup = true; p.text = t.text; }
  }
  // Hinweise aus Beifang (z. B. Liesmich im ZIP) nur zeigen, wenn sonst nichts erklärt werden muss
  if (p.activities.length) p.notes = p.notes.filter(n => n !== 'Unbekanntes Dateiformat.');
  return p;
}

/* ---------- WHOOP-CSV ---------- */
function parseCsv(text) {
  const s = text.replace(/^\uFEFF/, ''), line = s.slice(0, s.indexOf('\n') + 1 || s.length).replace(/"[^"]*"/g, '');
  const sep = [',', ';', '\t'].reduce((a, c) => line.split(c).length > line.split(a).length ? c : a);
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return { sep, rows: rows.filter(r => r.some(x => x.trim())) };
}
const norm = h => h.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Erster Name je Spalte: so steht er im englischen Export. Die deutschen Namen sind geraten.
const COLS = {
  cycleStart: ['cycle start time', 'zyklusbeginn', 'zyklusstart', 'zyklus startzeit', 'startzeit des zyklus', 'beginn des zyklus'],
  cycleEnd: ['cycle end time', 'zyklusende', 'zyklus endzeit', 'endzeit des zyklus', 'ende des zyklus'],
  zone: ['cycle timezone', 'zeitzone', 'zyklus zeitzone', 'zeitzone des zyklus'],
  wake: ['wake onset', 'aufwachzeit', 'aufwachzeitpunkt', 'aufwachen'],
  rec: ['recovery score', 'erholungswert', 'erholungsscore', 'erholung', 'regenerationswert'],
  rhr: ['resting heart rate', 'ruheherzfrequenz', 'ruhepuls'],
  hrv: ['heart rate variability', 'herzfrequenzvariabilität', 'hrv'],
  strain: ['day strain', 'tagesbelastung', 'tages strain', 'belastung'],
  perf: ['sleep performance', 'schlafleistung', 'schlafperformance'],
  sleep: ['asleep duration', 'schlafdauer', 'geschlafene zeit'],
  nap: ['nap', 'nickerchen'],
};
const WCOLS = {
  start: ['workout start time', 'trainingsbeginn', 'trainingsstart', 'beginn des trainings', 'startzeit des trainings'],
  end: ['workout end time', 'trainingsende', 'ende des trainings', 'endzeit des trainings'],
  dur: ['duration', 'dauer'],
  name: ['activity name', 'aktivität', 'name der aktivität', 'aktivitätsname'],
  strain: ['activity strain', 'aktivitätsbelastung', 'belastung'],
  hrMax: ['max hr', 'max hf', 'maximale herzfrequenz'],
  hr: ['average hr', 'durchschnittliche hf', 'durchschnittliche herzfrequenz'],
};
const METRICS = ['rec', 'rhr', 'hrv', 'strain', 'sleep', 'perf'];
const columns = (head, spec) => Object.fromEntries(Object.entries(spec).map(([k, names]) => [k, names.map(n => head.indexOf(n)).find(i => i >= 0) ?? -1]));

// „2027-01-05 07:12:33“ oder „05.01.2027 07:12“ -> „2027-01-05T07:12“, die Uhrzeit bleibt wie in der Datei
function localTime(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d?):(\d\d)/), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d\d?)\.(\d\d?)\.(\d{4}),? +(\d\d?):(\d\d)/))) [, d, mo, y] = m;
  else return null;
  if (!(+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 && +m[4] < 24 && +m[5] < 60)) return null;
  return `${y}-${pad(+mo)}-${pad(+d)}T${pad(+m[4])}:${m[5]}`;
}

function mergeDays(into, add) {
  for (const [date, d] of Object.entries(add)) {
    const t = into[date] ||= { ...d };
    for (const k of METRICS) t[k] ??= d[k];
  }
}

function readCsv(name, text) {
  const { sep, rows } = parseCsv(text);
  if (rows.length < 1 || rows[0].length < 2) return fail('Unbekanntes Dateiformat.');
  const head = rows[0].map(norm), c = columns(head, COLS), w = columns(head, WCOLS), data = rows.slice(1);
  if (/journal/i.test(name) || head.includes('question text') || head.includes('answered yes')) return part();
  const num = (r, i) => { const s = (r[i] ?? '').trim(); if (!s) return null; const n = Number(sep === ';' || /^-?\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s); return Number.isFinite(n) ? n : null; };
  const isWorkout = w.start >= 0, hasDate = c.wake >= 0 || c.cycleEnd >= 0 || c.cycleStart >= 0, hasMetric = METRICS.some(k => c[k] >= 0);
  const known = new Set([...Object.values(COLS), ...Object.values(WCOLS)].flat());
  const unknown = rows[0].filter((h, i) => h.trim() && !known.has(head[i])).map(h => h.trim());
  const hint = () => `Nicht erkannte WHOOP-Spalten: ${unknown.join(', ')}`.slice(0, MAX_NOTE);
  if (!isWorkout && !(hasDate && hasMetric)) {
    const looks = head.some(h => known.has(h) && h !== 'dauer' && h !== 'duration') || head.some(h => /cycle|zyklus|whoop|strain|recovery|erholung|hrv/.test(h));
    return fail(looks && unknown.length ? hint() : 'CSV-Datei ohne bekannte WHOOP-Spalten.');
  }
  const p = part({ whoop: true });
  // Bei anderssprachigen Spaltennamen lieber nachfragen, als Werte still zu verlieren
  const english = head.includes('cycle start time') || head.includes('workout start time');
  const missing = isWorkout ? ['name', 'strain', 'hr', 'hrMax'].some(k => w[k] < 0) || (w.dur < 0 && w.end < 0) : METRICS.some(k => c[k] < 0);
  if (!english && missing && unknown.length) p.notes.push(hint());
  if (isWorkout) {
    for (const r of data) {
      const start = localTime(r[w.start]);
      if (!start) { p.skipped++; continue; }
      const end = localTime(r[w.end]), min = num(r, w.dur);
      const sec = min != null ? min * 60 : end ? (Date.parse(end + 'Z') - Date.parse(start + 'Z')) / 1000 : null;
      p.workouts.push({ id: 'c-' + start, start, date: start.slice(0, 10), name: r[w.name]?.trim() || 'Training', sec: sec > 0 ? rnd(sec) : null, strain: num(r, w.strain), hr: num(r, w.hr), hrMax: num(r, w.hrMax), src: 'csv' });
    }
    return p;
  }
  p.cycles = c.rec >= 0 || c.strain >= 0;
  for (const r of data) {
    if (/^(true|yes|ja|wahr|1)$/i.test((r[c.nap] ?? '').trim())) continue;
    const when = localTime(r[c.wake]) || localTime(r[c.cycleEnd]) || localTime(r[c.cycleStart]);
    const day = Object.fromEntries(METRICS.map(k => [k, num(r, c[k])]));
    if (!when || METRICS.every(k => day[k] == null)) { p.skipped++; continue; }
    mergeDays(p.days, { [when.slice(0, 10)]: { ...day, src: 'csv' } });
  }
  return p;
}

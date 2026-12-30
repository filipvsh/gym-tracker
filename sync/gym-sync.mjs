#!/usr/bin/env node
// Holt WHOOP und Garmin auf dem Mac, legt alles verschlüsselt ins Fach. Keine Abhängigkeiten.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { get, newCode, parseCode, put } from '../js/fach.js';

export const SERVICE = 'gym-tracker', LABEL = 'com.filip.gym-sync', REDIRECT = 'https://filipvsh.github.io/gym-tracker/whoop.html';
export const SCOPES = 'offline read:recovery read:cycles read:workout read:sleep';
export const URLS = {
  whoopAuth: 'https://api.prod.whoop.com/oauth/oauth2/auth',
  whoopToken: 'https://api.prod.whoop.com/oauth/oauth2/token',
  whoopApi: 'https://api.prod.whoop.com/developer',
  garminToken: 'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token',
  garminList: 'https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=0&limit=50',
};
const DAY = 864e5, LOCK_STALE = 10 * 60e3, KEYCHAIN_LINE = 4000;

/* ---------- Reine Funktionen ---------- */
const pad = n => String(n).padStart(2, '0');
const localIso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const numOr = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const round = (v, d = 0) => (numOr(v) == null ? null : Math.round(v * 10 ** d) / 10 ** d);
export const cutoff = now => localIso(new Date(now - 30 * DAY));

// Ortsdatum eines Zeitpunkts mit WHOOP-Zeitzone („+01:00“, „-05:00“, „Z“).
export function localDate(time, offset) {
  const t = Date.parse(time); if (!Number.isFinite(t)) return null;
  const m = /^([+-])(\d\d):?(\d\d)$/.exec(offset || '');
  const min = m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0;
  return new Date(t + min * 60e3).toISOString().slice(0, 10);
}
const scored = r => (r?.score_state === 'SCORED' && r.score ? r.score : null);

export function mapWhoop({ recovery = [], cycles = [], sleep = [], workouts = [] }, now) {
  const from = cutoff(now), days = {};
  const recBy = new Map(recovery.map(r => [r.cycle_id, r]));
  const mainBy = new Map();
  const length = s => Date.parse(s.end) - Date.parse(s.start);
  for (const s of sleep) if (!s.nap && (!mainBy.has(s.cycle_id) || length(s) > length(mainBy.get(s.cycle_id)))) mainBy.set(s.cycle_id, s);
  for (const c of [...cycles].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))) {
    const s = mainBy.get(c.id), date = s ? localDate(s.end, s.timezone_offset) : localDate(c.start, c.timezone_offset);
    if (!date || date < from) continue;
    const r = scored(recBy.get(c.id)), sc = scored(s), st = sc?.stage_summary;
    const ms = st ? [st.total_light_sleep_time_milli, st.total_slow_wave_sleep_time_milli, st.total_rem_sleep_time_milli] : [];
    const d = {
      rec: round(r?.recovery_score), hrv: round(r?.hrv_rmssd_milli, 1), rhr: round(r?.resting_heart_rate),
      strain: round(scored(c)?.strain, 1),
      sleep: ms.length && ms.every(x => numOr(x) != null) ? round((ms[0] + ms[1] + ms[2]) / 6e4) : null,
      perf: round(sc?.sleep_performance_percentage),
    };
    if (Object.values(d).every(v => v == null)) continue;
    // Zwei Zyklen am selben Tag: vorhandene Werte nicht mit Leerem überschreiben.
    const old = days[date] || {};
    for (const k in d) d[k] ??= old[k] ?? null;
    days[date] = { ...d, src: 'api' };
  }
  const list = workouts.map(w => {
    const s = scored(w), sec = round((Date.parse(w.end) - Date.parse(w.start)) / 1000);
    return { id: w.id, start: w.start, date: localDate(w.start, w.timezone_offset), name: w.sport_name || 'Training', sec, strain: round(s?.strain, 1), hr: round(s?.average_heart_rate), hrMax: round(s?.max_heart_rate), m: round(s?.distance_meter), src: 'api' };
  }).filter(w => w.id && w.date && w.date >= from);
  return { days, workouts: list };
}

export function sportOf(typeKey) {
  const k = String(typeKey || '').toLowerCase();
  if (/swim/.test(k)) return 'swim';
  if (/rowing/.test(k)) return 'row';
  if (/ski/.test(k) && !/water|jet/.test(k)) return 'ski';
  if (/run/.test(k)) return 'run';
  if (/(cycling|biking|bike|bmx|ride)/.test(k) && !/motor/.test(k)) return 'bike';
  if (/strength/.test(k)) return 'strength';
  if (/hiking|mountaineering/.test(k)) return 'hike';
  return 'other';
}
export function mapGarmin(list, now) {
  const from = cutoff(now);
  return (Array.isArray(list) ? list : []).map(a => {
    if (!a || a.activityId == null) return null;
    const gmt = a.startTimeGMT ? Date.parse(String(a.startTimeGMT).replace(' ', 'T') + 'Z') : NaN;
    const start = Number.isFinite(gmt) ? new Date(gmt).toISOString() : a.startTimeLocal ? String(a.startTimeLocal).replace(' ', 'T') : null;
    const date = String(a.startTimeLocal || start || '').slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || date < from) return null;
    return { id: 'g-' + a.activityId, src: 'garmin', date, start, sport: sportOf(a.activityType?.typeKey), name: a.activityName || 'Aktivität', sec: round(a.duration), m: round(a.distance), hr: round(a.averageHR), hrMax: round(a.maxHR) };
  }).filter(Boolean);
}

export function plist({ node, script, log }) {
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${x(node)}</string><string>${x(script)}</string><string>lauf</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>7200</integer>
  <key>StandardOutPath</key><string>${x(log)}</string>
  <key>StandardErrorPath</key><string>${x(log)}</string>
</dict>
</plist>
`;
}

/* ---------- Schlüsselbund ---------- */
// Geheimnisse gehen über die Standardeingabe an „security -i“, nie als sichtbares Argument.
export const securityLine = (account, value) => {
  if (/[\x00-\x1f\x7f]/.test(value)) throw new Error('Der Wert enthält Zeilenumbrüche oder Steuerzeichen.');
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const line = `add-generic-password -U -s ${q(SERVICE)} -a ${q(account)} -w ${q(value)}\n`;
  if (Buffer.byteLength(line) > KEYCHAIN_LINE) throw new Error('Der Wert ist zu lang für den Schlüsselbund.');
  return line;
};
export function exec(cmd, args, input) {
  return new Promise(done => {
    const p = execFile(cmd, args, { maxBuffer: 1e6 }, (err, stdout, stderr) => done({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout, stderr }));
    p.stdin.on('error', () => {});
    p.stdin.end(input ?? '');
  });
}
export function macKeychain(run = exec) {
  const read = async account => {
    const r = await run('/usr/bin/security', ['find-generic-password', '-s', SERVICE, '-a', account, '-w']);
    if (r.code === 44) return null; // nicht vorhanden
    if (r.code !== 0) throw new Error('Der Schlüsselbund ist nicht lesbar. Entsperre den Mac und versuch es noch einmal.');
    return r.stdout.replace(/\n$/, '');
  };
  return {
    get: read,
    async set(account, value) {
      await run('/usr/bin/security', ['-i'], securityLine(account, value));
      if (await read(account) !== value) throw new Error('Speichern im Schlüsselbund hat nicht geklappt.');
    },
    async del(account) { await run('/usr/bin/security', ['delete-generic-password', '-s', SERVICE, '-a', account]); },
  };
}

/* ---------- Umgebung ---------- */
export function defaults(over = {}) {
  const home = over.home || homedir();
  return {
    keychain: macKeychain(), fetch: globalThis.fetch, now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)),
    run: exec, open: url => exec('/usr/bin/open', [url]), copy: text => exec('/usr/bin/pbcopy', [], text),
    ask, askHidden, print: s => console.log(s), urls: URLS, port: 8765, onListen: () => {}, authTimeout: 5 * 60e3,
    paths: {
      state: join(home, 'Library', 'Application Support', 'gym-sync'),
      plist: join(home, 'Library', 'LaunchAgents', LABEL + '.plist'),
      log: join(home, 'Library', 'Logs', 'gym-sync.log'),
      backup: join(home, 'Documents', 'Gym-Sicherung'),
    },
    node: process.execPath, script: fileURLToPath(import.meta.url), uid: process.getuid?.() ?? 501,
    ...over,
  };
}
function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(done => rl.question(question, a => { rl.close(); done(a.trim()); }));
}
function askHidden(question) {
  if (!process.stdin.isTTY) return Promise.reject(new Error('Bitte direkt im Terminal ausführen.'));
  process.stdout.write(question + '(Eingabe bleibt unsichtbar) ');
  // Die Ausgabe von readline läuft ins Leere, so erscheint nichts Getipptes.
  const rl = readline.createInterface({ input: process.stdin, output: new Writable({ write: (c, e, done) => done() }), terminal: true });
  return new Promise(done => rl.question('', a => { rl.close(); process.stdout.write('\n'); done(a.trim()); }));
}

// Fehler mit Status für die App. Texte enthalten nie Antworten, Schlüssel oder Werte.
class SyncError extends Error { constructor(status, message) { super(message); this.status = status; } }
const request = async (deps, url, opts, who) => {
  try { return await deps.fetch(url, { ...opts, signal: AbortSignal.timeout(20_000), redirect: 'error' }); }
  catch { throw new SyncError('fehler', `${who} ist nicht erreichbar. Der nächste Lauf versucht es wieder.`); }
};
const json = async (res, who) => { try { return await res.json(); } catch { throw new SyncError('fehler', `${who} hat unlesbar geantwortet.`); } };

/* ---------- Sperre ---------- */
export async function withLock(deps, fn) {
  await mkdir(deps.paths.state, { recursive: true, mode: 0o700 });
  const file = join(deps.paths.state, 'lock'), mine = randomBytes(8).toString('hex');
  const take = () => writeFile(file, JSON.stringify({ id: mine, at: deps.now() }), { flag: 'wx', mode: 0o600 });
  try { await take(); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let at = null; try { at = JSON.parse(await readFile(file, 'utf8')).at; } catch {}
    at ??= await stat(file).then(s => s.mtimeMs, () => 0);
    if (deps.now() - at < LOCK_STALE) return { busy: true };
    await rm(file, { force: true });
    try { await take(); } catch { return { busy: true }; }
  }
  try { return { busy: false, value: await fn() }; }
  finally { try { if (JSON.parse(await readFile(file, 'utf8')).id === mine) await rm(file, { force: true }); } catch {} }
}

/* ---------- WHOOP ---------- */
async function whoopClient(deps) {
  const id = await deps.keychain.get('whoop-id'), secret = await deps.keychain.get('whoop-secret');
  return id && secret ? { id, secret } : null;
}
async function tokenRequest(deps, params) {
  const res = await request(deps, deps.urls.whoopToken, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() }, 'WHOOP');
  if (res.status === 400 || res.status === 401) throw new SyncError('anmelden', 'WHOOP will eine neue Anmeldung: node sync/gym-sync.mjs whoop');
  if (!res.ok) throw new SyncError('fehler', `WHOOP-Anmeldung meldet Fehler ${res.status}. Der nächste Lauf versucht es wieder.`);
  const t = await json(res, 'WHOOP');
  if (!t.access_token || !t.refresh_token) throw new SyncError('anmelden', 'WHOOP hat keinen Dauer-Zugang geschickt. Prüfe den Scope „offline“ und melde dich neu an.');
  return t;
}
// Reihenfolge zählt: erst den neuen Refresh-Token sichern, der alte ist schon tot.
async function saveTokens(deps, t) {
  await deps.keychain.set('whoop-refresh', t.refresh_token);
  const expires = deps.now() + (Number(t.expires_in) || 3600) * 1000;
  try { await deps.keychain.set('whoop-access', expires + ' ' + t.access_token); }
  catch { await deps.keychain.del('whoop-access'); } // dann wird beim nächsten Mal neu erneuert
  return t.access_token;
}
export async function accessToken(deps, force = false) {
  const client = await whoopClient(deps), refresh = await deps.keychain.get('whoop-refresh');
  if (!client || !refresh) throw new SyncError('anmelden', 'WHOOP ist noch nicht verbunden: node sync/gym-sync.mjs whoop');
  const [exp, token] = ((await deps.keychain.get('whoop-access')) || '').split(' ');
  if (!force && token && Number(exp) - deps.now() > 120e3) return token;
  return saveTokens(deps, await tokenRequest(deps, { grant_type: 'refresh_token', refresh_token: refresh, client_id: client.id, client_secret: client.secret, scope: 'offline' }));
}
async function fetchAll(deps, path, session) {
  const end = new Date(deps.now()).toISOString(), start = new Date(deps.now() - 30 * DAY).toISOString();
  const records = []; let next = null, pages = 0;
  do {
    const url = new URL(deps.urls.whoopApi + path);
    url.search = new URLSearchParams({ limit: '25', start, end, ...(next ? { nextToken: next } : {}) });
    let res, waits = 0;
    for (;;) {
      res = await request(deps, url.href, { headers: { Authorization: 'Bearer ' + session.token } }, 'WHOOP');
      if (res.status === 429 && waits < 2) {
        const sec = Number(res.headers.get('x-ratelimit-reset') ?? 60);
        if (sec > 120) throw new SyncError('fehler', 'WHOOP-Abfragegrenze erreicht. Der nächste Lauf versucht es wieder.');
        waits++; await deps.sleep((Number.isFinite(sec) ? sec + 1 : 60) * 1000); continue;
      }
      if (res.status === 401 && !session.retried) { session.retried = true; session.token = await accessToken(deps, true); continue; }
      break;
    }
    if (res.status === 401 || res.status === 403) throw new SyncError('anmelden', 'WHOOP verweigert den Zugriff. Neu anmelden: node sync/gym-sync.mjs whoop');
    if (!res.ok) throw new SyncError('fehler', `WHOOP meldet Fehler ${res.status}. Der nächste Lauf versucht es wieder.`);
    const body = await json(res, 'WHOOP');
    records.push(...(body.records || [])); next = body.next_token || null;
  } while (next && ++pages < 40);
  return records;
}
export async function whoopData(deps) {
  const session = { token: await accessToken(deps), retried: false };
  const recovery = await fetchAll(deps, '/v2/recovery', session), cycles = await fetchAll(deps, '/v2/cycle', session);
  const sleep = await fetchAll(deps, '/v2/activity/sleep', session), workouts = await fetchAll(deps, '/v2/activity/workout', session);
  return mapWhoop({ recovery, cycles, sleep, workouts }, deps.now());
}

// Anmeldung: kurzer Server nur auf diesem Rechner, wartet auf die Weiterleitung von whoop.html.
export async function whoopLogin(deps, client) {
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const state = Array.from({ length: 8 }, () => abc[randomInt(abc.length)]).join('');
  let settle;
  const code = new Promise((ok, no) => { settle = { ok, no }; });
  code.catch(() => {});
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const send = (status, text) => { res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }); res.end(text); };
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': new URL(REDIRECT).origin, 'Access-Control-Allow-Private-Network': 'true' }); return res.end(); }
    if (url.pathname === '/ping') return send(200, 'ok');
    if (url.pathname !== '/callback') return send(404, 'Nicht gefunden.');
    if (url.searchParams.get('state') !== state) return send(400, 'Diese Antwort passt nicht zu deiner Anmeldung. Starte den Befehl neu.');
    if (url.searchParams.get('error')) { send(200, 'WHOOP hat die Freigabe abgelehnt. Du kannst das Fenster schließen.'); return settle.no(new Error('Die Freigabe bei WHOOP wurde abgelehnt oder ist fehlgeschlagen.')); }
    if (!url.searchParams.get('code')) return send(400, 'Es fehlt der Code.');
    send(200, 'Angekommen. Schau ins Terminal, dort steht, ob alles geklappt hat.'); settle.ok(url.searchParams.get('code'));
  });
  await new Promise((ok, no) => { server.once('error', () => no(new Error('Port 8765 ist belegt. Läuft der Befehl schon in einem anderen Fenster?'))); server.listen(deps.port, '127.0.0.1', ok); });
  const timer = setTimeout(() => settle.no(new Error('Keine Antwort von WHOOP innerhalb von 5 Minuten.')), deps.authTimeout);
  try {
    deps.onListen(server.address().port);
    const url = deps.urls.whoopAuth + '?' + new URLSearchParams({ response_type: 'code', client_id: client.id, redirect_uri: REDIRECT, scope: SCOPES, state });
    deps.print('Der Browser öffnet die WHOOP-Freigabe. Falls nicht, kopiere diese Adresse in den Browser:\n' + url);
    await deps.open(url);
    const got = await code;
    const locked = await withLock(deps, async () => saveTokens(deps, await tokenRequest(deps, { grant_type: 'authorization_code', code: got, redirect_uri: REDIRECT, client_id: client.id, client_secret: client.secret })));
    if (locked.busy) throw new Error('Gerade läuft ein Abgleich. Starte den Befehl in einer Minute noch einmal.');
  } finally { clearTimeout(timer); server.close(); server.closeAllConnections(); }
}

/* ---------- Garmin ---------- */
export async function garminData(deps, key) {
  const refused = () => new SyncError('anmelden', 'Garmin lehnt den Schlüssel ab (abgelaufen?). Neuen erstellen: node sync/gym-sync.mjs garmin');
  const tr = await request(deps, deps.urls.garminToken, { method: 'POST', headers: { Authorization: 'ApiKey ' + key, Accept: '*/*' } }, 'Garmin');
  if (tr.status === 401 || tr.status === 403) throw refused();
  if (!tr.ok) throw new SyncError('fehler', `Garmin meldet Fehler ${tr.status}. Der nächste Lauf versucht es wieder.`);
  // Laut Garmins eigener Bibliothek kommt der Token als nackter Text, JSON wird trotzdem verstanden.
  let token = (await tr.text()).trim();
  if (token.startsWith('{') || token.startsWith('"')) {
    try { const o = JSON.parse(token); token = typeof o === 'string' ? o : o.access_token || o.accessToken || o.token || ''; } catch { token = ''; }
  }
  if (!/^[A-Za-z0-9._~+/=-]+$/.test(token)) throw new SyncError('fehler', 'Garmin hat keinen lesbaren Token geschickt.');
  const res = await request(deps, deps.urls.garminList, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } }, 'Garmin');
  if (res.status === 401 || res.status === 403) throw refused();
  if (!res.ok) throw new SyncError('fehler', `Garmin meldet Fehler ${res.status}. Der nächste Lauf versucht es wieder.`);
  const list = res.status === 204 ? [] : await json(res, 'Garmin');
  if (!Array.isArray(list)) throw new SyncError('fehler', 'Garmin hat keine Liste geschickt.');
  return mapGarmin(list, deps.now());
}

/* ---------- Befehle ---------- */
const failed = e => ({ status: e instanceof SyncError ? e.status : 'fehler', text: e instanceof SyncError ? e.message : 'Unerwarteter Fehler. Der nächste Lauf versucht es wieder.' });
async function source(configured, off, fetcher, empty) {
  try {
    if (!await configured()) return { status: 'aus', text: off, ...empty };
    return { status: 'ok', text: 'Alles gut.', ...await fetcher() };
  } catch (e) { return { ...failed(e), ...empty }; }
}
async function needCode(deps) {
  const code = await deps.keychain.get('code');
  if (!code) throw new Error('Noch nicht eingerichtet: node sync/gym-sync.mjs einrichten');
  return code;
}
export async function lauf(deps) {
  const r = await withLock(deps, async () => {
    const code = await needCode(deps);
    const whoop = await source(() => whoopClient(deps), 'WHOOP ist nicht eingerichtet.', () => whoopData(deps), { days: {}, workouts: [] });
    const garmin = await source(() => deps.keychain.get('garmin'), 'Garmin ist nicht eingerichtet.', async () => ({ activities: await garminData(deps, await deps.keychain.get('garmin')) }), { activities: [] });
    const data = { v: 1, at: new Date(deps.now()).toISOString(), whoop, garmin };
    let error = null;
    try { await put(code, 'daten', data, deps.fetch); } catch (e) { error = e.message; }
    await writeFile(join(deps.paths.state, 'last.json'), JSON.stringify({ at: data.at, whoop: whoop.status, garmin: garmin.status, fach: error ? 'fehler' : 'ok' }), { mode: 0o600 });
    deps.print(`${data.at} WHOOP: ${whoop.status}${whoop.status === 'ok' ? '' : ' (' + whoop.text + ')'} | Garmin: ${garmin.status}${garmin.status === 'ok' ? '' : ' (' + garmin.text + ')'} | Fach: ${error || 'ok'}`);
    return { data, ok: !error };
  });
  if (r.busy) { deps.print('Es läuft schon ein Abgleich, dieser wird übersprungen.'); return { busy: true, ok: true }; }
  return r.value;
}
// Beim Abschalten und beim Codewechsel die WHOOP- und Garmin-Werte im Fach leeren. Klappt das nicht, verfallen sie nach 7 Tagen.
async function leeren(deps, code) {
  if (!code) return; const t = 'Der automatische Abgleich ist aus.';
  try { await put(code, 'daten', { v: 1, at: new Date(deps.now()).toISOString(), whoop: { status: 'aus', text: t, days: {}, workouts: [] }, garmin: { status: 'aus', text: t, activities: [] } }, deps.fetch); }
  catch { deps.print('Das Fach ließ sich nicht leeren. Die Werte darin verfallen nach 7 Tagen.'); }
}
export async function einrichten(deps) {
  let code = await deps.keychain.get('code');
  if (code && (await deps.ask('Es gibt schon einen Kopplungscode. Neuen erzeugen? Das Handy muss dann neu gekoppelt werden. (j/N) ')).toLowerCase() !== 'j') {
    await deps.copy(code); deps.print('Der vorhandene Code liegt wieder in der Zwischenablage.');
  } else {
    const url = await deps.ask('Project URL (https://….supabase.co): '), key = await deps.ask('Publishable- oder anon-Schlüssel: ');
    const neu = newCode(url, key); await leeren(deps, code); code = neu;
    await deps.keychain.set('code', code);
    await deps.copy(code);
    deps.print('Kopplungscode erzeugt und in die Zwischenablage gelegt. Füge ihn jetzt am iPhone in der App ein.');
  }
  try { await get(code, 'daten', deps.fetch); deps.print('Das Fach ist erreichbar.'); }
  catch (e) { deps.print('Achtung: ' + e.message); }
}
export async function whoopSetup(deps) {
  let client = await whoopClient(deps);
  if (!client || (await deps.ask('Client ID und Secret neu eingeben? (j/N) ')).toLowerCase() === 'j') {
    client = { id: await deps.ask('WHOOP Client ID: '), secret: await deps.askHidden('WHOOP Client Secret: ') };
    if (!client.id || !client.secret) throw new Error('Beides wird gebraucht.');
    await deps.keychain.set('whoop-id', client.id); await deps.keychain.set('whoop-secret', client.secret);
  }
  await whoopLogin(deps, client);
  deps.print('WHOOP ist verbunden.');
}
export async function garminSetup(deps) {
  const key = await deps.askHidden('Garmin Personal API Key: ');
  if (!key) throw new Error('Kein Schlüssel eingegeben.');
  await deps.keychain.set('garmin', key);
  try { const n = (await garminData(deps, key)).length; deps.print(`Garmin ist verbunden (${n} Aktivitäten in den letzten 30 Tagen).`); }
  catch (e) { deps.print('Gespeichert, aber der Test ging schief: ' + e.message); }
}
export async function dauer(deps, mode) {
  const domain = 'gui/' + deps.uid;
  if (mode !== 'an' && mode !== 'aus') throw new Error('Bitte „dauer an“ oder „dauer aus“.');
  await deps.run('/bin/launchctl', ['bootout', `${domain}/${LABEL}`]); // Fehler egal: war vielleicht nicht geladen
  if (mode === 'aus') { await rm(deps.paths.plist, { force: true }); await leeren(deps, await deps.keychain.get('code')); deps.print('Der automatische Abgleich ist aus.'); return; }
  await needCode(deps);
  await mkdir(dirname(deps.paths.plist), { recursive: true }); await mkdir(dirname(deps.paths.log), { recursive: true });
  await writeFile(deps.paths.plist, plist({ node: deps.node, script: deps.script, log: deps.paths.log }));
  const r = await deps.run('/bin/launchctl', ['bootstrap', domain, deps.paths.plist]);
  if (r.code !== 0) throw new Error('macOS hat den Dienst nicht gestartet. Versuch „dauer aus“ und dann noch einmal „dauer an“.');
  deps.print('Der Abgleich läuft jetzt bei jeder Anmeldung und alle 2 Stunden. Protokoll: ' + deps.paths.log);
}
export async function status(deps) {
  const has = async k => !!await deps.keychain.get(k);
  deps.print('Kopplungscode: ' + (await has('code') ? 'vorhanden' : 'fehlt'));
  deps.print('WHOOP: ' + (await has('whoop-refresh') ? 'verbunden' : await has('whoop-id') ? 'App gespeichert, Anmeldung fehlt' : 'aus'));
  deps.print('Garmin: ' + (await has('garmin') ? 'Schlüssel gespeichert' : 'aus'));
  deps.print('Automatik: ' + (await stat(deps.paths.plist).then(() => 'an', () => 'aus')));
  try { const l = JSON.parse(await readFile(join(deps.paths.state, 'last.json'), 'utf8')); deps.print(`Letzter Lauf: ${new Date(l.at).toLocaleString('de-DE')} (WHOOP ${l.whoop}, Garmin ${l.garmin}, Fach ${l.fach})`); }
  catch { deps.print('Letzter Lauf: noch keiner'); }
}
export async function sicherung(deps) {
  const r = await get(await needCode(deps), 'sicherung', deps.fetch);
  if (!r) { deps.print('Im Fach liegt noch keine Sicherung vom Handy.'); return null; }
  // WHOOP-Werte aus der Schnittstelle dürfen nicht dauerhaft gespeichert werden.
  const obj = r.obj, w = obj?.whoop;
  if (w?.days) w.days = Object.fromEntries(Object.entries(w.days).filter(([, d]) => d?.src !== 'api'));
  if (w?.workouts) w.workouts = w.workouts.filter(x => x?.src !== 'api');
  await mkdir(deps.paths.backup, { recursive: true, mode: 0o700 });
  const file = join(deps.paths.backup, localIso(new Date(deps.now())) + '.json');
  await writeFile(file, JSON.stringify(obj, null, 1), { mode: 0o600 }); await chmod(file, 0o600);
  deps.print(`Sicherung gespeichert: ${file} (Stand im Fach: ${new Date(r.at).toLocaleString('de-DE')})`);
  return file;
}

export async function main(args, deps = defaults()) {
  const [cmd, arg] = args;
  const cmds = { einrichten, whoop: whoopSetup, garmin: garminSetup, status, sicherung, dauer: d => dauer(d, arg), lauf: async d => { if (!(await lauf(d)).ok) process.exitCode = 1; } };
  if (!Object.hasOwn(cmds, cmd)) { deps.print('Befehle: einrichten | whoop | garmin | lauf | dauer an | dauer aus | status | sicherung'); return; }
  await cmds[cmd](deps);
}
const direct = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (direct()) main(process.argv.slice(2)).catch(e => { console.error('Fehler: ' + e.message); process.exitCode = 1; });

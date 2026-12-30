// Alles erfunden. Kein echter Schlüsselbund, kein launchd, kein ~/Library: alles in einem Temp-Ordner.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as s from '../sync/gym-sync.mjs';
import { newCode, open, put } from '../js/fach.js';
import { pruneWhoop } from '../js/calc.js';

const NOW = Date.parse('2026-12-30T12:00:00Z');

// Ein Server spielt WHOOP, Garmin und das Fach.
async function world() {
  const w = { log: [], rows: new Map(), refresh: 'r0', access: null, n: 0, limit429: 0, broken: {}, sleeps: [] };
  const sc = 'SCORED';
  const data = {
    '/v2/cycle': [
      { id: 1, start: '2026-12-27T21:30:00Z', timezone_offset: '+01:00', score_state: sc, score: { strain: 12.34 } },
      { id: 2, start: '2026-12-28T23:30:00Z', timezone_offset: '+01:00', score_state: 'PENDING_SCORE' },
      { id: 3, start: '2026-12-20T23:30:00Z', timezone_offset: '+01:00', score_state: sc, score: { strain: 5 } },
    ],
    '/v2/recovery': [
      { cycle_id: 1, score_state: sc, score: { recovery_score: 66, resting_heart_rate: 51, hrv_rmssd_milli: 71.26 } },
      { cycle_id: 2, score_state: 'UNSCORABLE', score: { recovery_score: 1 } },
    ],
    '/v2/activity/sleep': [
      { id: 'n', cycle_id: 1, nap: true, start: '2026-12-28T12:00:00Z', end: '2026-12-28T13:00:00Z', timezone_offset: '+01:00', score_state: sc, score: {} },
      { id: 's', cycle_id: 1, nap: false, start: '2026-12-27T22:00:00Z', end: '2026-12-28T06:00:00Z', timezone_offset: '+01:00', score_state: sc, score: { stage_summary: { total_light_sleep_time_milli: 14400000, total_slow_wave_sleep_time_milli: 5400000, total_rem_sleep_time_milli: 5400000 }, sleep_performance_percentage: 88 } },
    ],
    '/v2/activity/workout': Array.from({ length: 30 }, (_, i) => ({ id: 'w' + i, start: '2026-12-29T23:30:00Z', end: '2026-12-30T00:00:00Z', timezone_offset: i ? '-05:00' : '+01:00', sport_name: 'running', score_state: i === 1 ? 'PENDING_SCORE' : sc, score: { strain: 8, average_heart_rate: 140, max_heart_rate: 170, distance_meter: 5000.4 } })),
  };
  w.server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const url = new URL(req.url, 'http://x'), auth = req.headers.authorization;
    w.log.push({ path: url.pathname, query: url.searchParams, body, auth });
    const send = (status, o, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (w.broken[url.pathname]) return send(w.broken[url.pathname], {});
    if (url.pathname === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('client_id') !== 'cid' || p.get('client_secret') !== 'csecret') return send(401, {});
      if (p.get('grant_type') === 'authorization_code' ? p.get('code') !== 'thecode' : p.get('refresh_token') !== w.refresh) return send(400, { error: 'invalid_grant' });
      w.n++; w.refresh = 'r' + w.n; w.access = 'a' + w.n;
      return send(200, { access_token: w.access, refresh_token: w.refresh, expires_in: 3600 });
    }
    if (url.pathname.startsWith('/whoop/')) {
      if (auth !== 'Bearer ' + w.access) return send(401, {});
      if (w.limit429 > 0) { w.limit429--; return send(429, {}, { 'X-RateLimit-Reset': '7' }); }
      const list = data[url.pathname.slice(6)], at = Number(url.searchParams.get('nextToken') || 0);
      return send(200, { records: list.slice(at, at + 25), ...(list.length > at + 25 ? { next_token: String(at + 25) } : {}) });
    }
    if (url.pathname === '/garmin/token') return auth === 'ApiKey gkey' ? send(200, w.garminToken || 'aaa.bbb.ccc') : send(401, {});
    if (url.pathname === '/garmin/list') return auth === 'Bearer aaa.bbb.ccc' ? send(200, [
      { activityId: 11, activityName: 'Lauf', startTimeLocal: '2026-12-29 18:00:00', startTimeGMT: '2026-12-29 17:00:00', activityType: { typeKey: 'trail_running' }, duration: 1800.4, distance: 5000.6, averageHR: 150, maxHR: 180 },
      { activityId: 12, startTimeLocal: '2026-12-28T07:00:00.0' },
      { activityId: 13, startTimeLocal: '2026-09-01 07:00:00' },
      { activityName: 'ohne Nummer' }, null,
    ]) : send(401, {});
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const b = JSON.parse(body);
      if (url.pathname.endsWith('gym_schreiben')) { w.rows.set(b.p_id, b.p_blob); return send(200, '"2026-12-30T12:00:00Z"'); }
      return send(200, w.rows.has(b.p_id) ? { blob: w.rows.get(b.p_id), at: '2026-12-30T12:00:00Z' } : null);
    }
    send(404, {});
  });
  await new Promise(ok => w.server.listen(0, '127.0.0.1', ok));
  w.base = 'http://127.0.0.1:' + w.server.address().port;
  w.home = await mkdtemp(join(tmpdir(), 'gymsync-'));
  w.store = new Map(); w.writes = []; w.prints = []; w.runs = []; w.now = NOW;
  w.deps = s.defaults({
    home: w.home, port: 0, now: () => w.now, sleep: async ms => { w.sleeps.push(ms); },
    keychain: { get: async k => w.store.get(k) ?? null, set: async (k, v) => { w.writes.push([k, w.log.length]); w.store.set(k, v); }, del: async k => { w.store.delete(k); } },
    run: async (...a) => { w.runs.push(a); return { code: 0 }; }, open: async () => {}, copy: async t => { w.clip = t; }, print: t => w.prints.push(t),
    ask: async () => '', askHidden: async () => '',
    urls: { whoopAuth: w.base + '/auth', whoopToken: w.base + '/token', whoopApi: w.base + '/whoop', garminToken: w.base + '/garmin/token', garminList: w.base + '/garmin/list' },
  });
  w.code = newCode(w.base, 'sb_publishable_erfundenerTestwert');
  w.connect = () => { w.store.set('code', w.code); w.store.set('whoop-id', 'cid'); w.store.set('whoop-secret', 'csecret'); w.store.set('whoop-refresh', 'r0'); w.store.set('garmin', 'gkey'); };
  w.close = async () => { w.server.closeAllConnections(); w.server.close(); await rm(w.home, { recursive: true, force: true }); };
  return w;
}
const withWorld = fn => async () => { const w = await world(); try { await fn(w); } finally { await w.close(); } };

test('WHOOP-Anmeldung: state geprüft, Code getauscht', withWorld(async w => {
  let port, authUrl, wrong, ping;
  w.deps.onListen = p => { port = p; };
  w.deps.ask = async () => 'cid'; w.deps.askHidden = async () => 'csecret';
  w.deps.open = async u => {
    authUrl = new URL(u);
    const hit = q => fetch(`http://127.0.0.1:${port}${q}`);
    ping = (await hit('/ping')).status;
    wrong = (await hit('/callback?code=thecode&state=falsch12')).status;
    await hit('/callback?code=thecode&state=' + authUrl.searchParams.get('state'));
  };
  await s.whoopSetup(w.deps);
  assert.equal(ping, 200); assert.equal(wrong, 400);
  assert.match(authUrl.searchParams.get('state'), /^[A-Za-z0-9]{8}$/);
  assert.equal(authUrl.searchParams.get('scope'), 'offline read:recovery read:cycles read:workout read:sleep');
  assert.equal(authUrl.searchParams.get('redirect_uri'), 'https://filipvsh.github.io/gym-tracker/whoop.html');
  assert.equal(authUrl.searchParams.get('response_type'), 'code');
  assert.equal(w.store.get('whoop-refresh'), 'r1');
  assert.ok(!w.prints.join().includes('csecret'));
  await assert.rejects(fetch(`http://127.0.0.1:${port}/ping`), 'Server ist wieder zu');
}));
test('WHOOP-Anmeldung abgelehnt', withWorld(async w => {
  let port;
  w.deps.onListen = p => { port = p; };
  w.deps.open = async u => { await fetch(`http://127.0.0.1:${port}/callback?error=access_denied&state=${new URL(u).searchParams.get('state')}`); };
  await assert.rejects(s.whoopLogin(w.deps, { id: 'cid', secret: 'csecret' }), /abgelehnt/);
  assert.equal(w.store.size, 0);
}));
test('Token-Wechsel: erst sichern, nur bei Ablauf erneuern, alter ist tot', withWorld(async w => {
  w.connect();
  assert.equal(await s.accessToken(w.deps), 'a1');
  assert.deepEqual(w.writes.map(x => x[0]), ['whoop-refresh', 'whoop-access']);
  assert.match(w.log[0].body, /scope=offline/);
  w.now += 50 * 60e3; assert.equal(await s.accessToken(w.deps), 'a1'); assert.equal(w.log.length, 1);
  w.now += 9 * 60e3; assert.equal(await s.accessToken(w.deps), 'a2', 'weniger als 2 Minuten Rest');
  w.store.set('whoop-refresh', 'r0'); w.now += 3600e3;
  await assert.rejects(s.accessToken(w.deps), e => e.status === 'anmelden');
}));
test('Voller Lauf: Seiten, 429, Zeitzonen, ungewertet, verschlüsselt', withWorld(async w => {
  w.connect(); w.limit429 = 2;
  const { data, ok } = await s.lauf(w.deps);
  assert.ok(ok); assert.equal(data.whoop.status, 'ok'); assert.equal(data.garmin.status, 'ok');
  assert.deepEqual(w.sleeps, [8000, 8000]);
  const q = w.log.find(l => l.path === '/whoop/v2/recovery').query;
  assert.equal(q.get('limit'), '25'); assert.equal(q.get('start'), '2026-11-30T12:00:00.000Z'); assert.equal(q.get('end'), '2026-12-30T12:00:00.000Z');
  assert.ok(w.log.some(l => l.query.get('nextToken') === '25'));
  assert.equal(data.whoop.workouts.length, 30);
  assert.deepEqual(data.whoop.days['2026-12-28'], { rec: 66, hrv: 71.3, rhr: 51, strain: 12.3, sleep: 420, perf: 88, src: 'api' });
  assert.equal(data.whoop.days['2026-12-29'], undefined, 'ungewerteter Tag ohne Werte fehlt');
  assert.equal(data.whoop.days['2026-12-21'].strain, 5, 'ohne Schlaf zählt der Zyklusbeginn in Ortszeit');
  const [a, b] = data.whoop.workouts;
  assert.deepEqual(a, { id: 'w0', start: '2026-12-29T23:30:00Z', date: '2026-12-30', name: 'running', sec: 1800, strain: 8, hr: 140, hrMax: 170, m: 5000, src: 'api' });
  assert.equal(b.date, '2026-12-29'); assert.equal(b.strain, null); assert.equal(b.hr, null);
  assert.deepEqual(data.garmin.activities[0], { id: 'g-11', src: 'garmin', date: '2026-12-29', start: '2026-12-29T17:00:00.000Z', sport: 'run', name: 'Lauf', sec: 1800, m: 5001, hr: 150, hrMax: 180 });
  assert.equal(data.garmin.activities.length, 2); assert.equal(data.garmin.activities[1].sec, null); assert.equal(data.garmin.activities[1].sport, 'other');
  assert.deepEqual(await open(w.code, 'daten', [...w.rows.values()][0]), data);
  assert.ok(!/66|running|csecret|gkey|GYM1|a1\b/.test(w.prints.join().replace(/^\S+ /, '')), 'Protokoll ohne Werte');
  assert.deepEqual(await readdir(w.deps.paths.state), ['last.json']);
  assert.ok(!(await readFile(join(w.deps.paths.state, 'last.json'), 'utf8')).includes('running'));
  assert.equal(Object.keys(pruneWhoop(data.whoop, '2026-12-30').days).length, 2, 'passt zur App');
}));
test('Eine Quelle kaputt, die andere läuft', withWorld(async w => {
  w.connect(); w.broken['/whoop/v2/cycle'] = 500;
  let r = (await s.lauf(w.deps)).data;
  assert.equal(r.whoop.status, 'fehler'); assert.deepEqual(r.whoop.days, {}); assert.equal(r.garmin.status, 'ok');
  w.broken = {}; w.store.set('garmin', 'falsch'); w.garminToken = undefined;
  r = (await s.lauf(w.deps)).data;
  assert.equal(r.whoop.status, 'ok'); assert.equal(r.garmin.status, 'anmelden'); assert.match(r.garmin.text, /garmin/);
  w.store.set('whoop-refresh', 'tot'); w.store.delete('whoop-access'); w.store.delete('garmin');
  r = (await s.lauf(w.deps)).data;
  assert.equal(r.whoop.status, 'anmelden'); assert.equal(r.garmin.status, 'aus');
  for (const k of ['whoop-id', 'whoop-secret']) w.store.delete(k);
  assert.equal((await s.lauf(w.deps)).data.whoop.status, 'aus');
}));
test('Garmin-Token auch als JSON', withWorld(async w => {
  for (const t of [{ access_token: 'aaa.bbb.ccc' }, { token: 'aaa.bbb.ccc' }, '"aaa.bbb.ccc"', 'aaa.bbb.ccc\n']) {
    w.garminToken = t; assert.equal((await s.garminData(w.deps, 'gkey')).length, 2);
  }
  w.garminToken = '<html>'; await assert.rejects(s.garminData(w.deps, 'gkey'), /lesbaren Token/);
}));
test('401 vor Ablauf: einmal erneuern', withWorld(async w => {
  w.connect(); w.store.set('whoop-access', `${NOW + 3600e3} veraltet`);
  assert.equal((await s.lauf(w.deps)).data.whoop.status, 'ok');
  assert.equal(w.log.filter(l => l.path === '/token').length, 1);
}));
test('429 bleibt: nach 2 Versuchen Schluss', withWorld(async w => {
  w.connect(); w.limit429 = 99;
  const r = (await s.lauf(w.deps)).data;
  assert.equal(r.whoop.status, 'fehler'); assert.equal(w.sleeps.length, 2); assert.equal(r.garmin.status, 'ok');
}));
test('Fach nicht da: Lauf meldet es', withWorld(async w => {
  w.connect(); w.broken['/rest/v1/rpc/gym_schreiben'] = 404;
  assert.equal((await s.lauf(w.deps)).ok, false);
  assert.match(w.prints.at(-1), /nicht eingerichtet/);
}));
test('Sperre: kein Doppellauf, alte Sperre verfällt', withWorld(async w => {
  w.connect(); await mkdir(w.deps.paths.state, { recursive: true });
  const lock = join(w.deps.paths.state, 'lock');
  await writeFile(lock, JSON.stringify({ id: 'x', at: NOW - 60e3 }));
  assert.equal((await s.lauf(w.deps)).busy, true); assert.equal(w.log.length, 0);
  await writeFile(lock, JSON.stringify({ id: 'x', at: NOW - 11 * 60e3 }));
  assert.equal((await s.lauf(w.deps)).ok, true);
  await assert.rejects(stat(lock));
}));
test('einrichten, dauer an/aus, status', withWorld(async w => {
  const answers = [w.base, 'sb_publishable_erfundenerTestwert'];
  w.deps.ask = async () => answers.shift();
  await s.einrichten(w.deps);
  assert.equal(w.clip, w.store.get('code')); assert.ok(!w.prints.join().includes('GYM1'));
  w.deps.ask = async () => 'n'; const old = w.clip; await s.einrichten(w.deps); assert.equal(w.clip, old);
  await s.dauer(w.deps, 'an');
  const p = await readFile(w.deps.paths.plist, 'utf8');
  assert.ok(w.deps.paths.plist.startsWith(w.home));
  assert.ok(p.includes(process.execPath) && p.includes('<integer>7200</integer>') && p.includes('<string>lauf</string>') && p.includes('RunAtLoad'));
  assert.deepEqual(w.runs.map(r => r[1][0]), ['bootout', 'bootstrap']);
  await s.status(w.deps); assert.match(w.prints.join('\n'), /Automatik: an/); assert.ok(!w.prints.join().includes('GYM1'));
  await s.dauer(w.deps, 'aus'); await assert.rejects(stat(w.deps.paths.plist));
}));
test('Sicherung: Rechte 600, ohne WHOOP-API-Werte', withWorld(async w => {
  w.store.set('code', w.code);
  assert.equal(await s.sicherung(w.deps), null);
  await put(w.code, 'sicherung', { v: 2, log: [], whoop: { days: { '2026-12-29': { src: 'api' }, '2026-01-01': { src: 'csv' } }, workouts: [{ src: 'api' }] } });
  const file = await s.sicherung(w.deps);
  assert.ok(file.startsWith(w.home) && file.endsWith('2026-12-30.json'));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const o = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(Object.keys(o.whoop.days), ['2026-01-01']); assert.deepEqual(o.whoop.workouts, []);
}));
test('Schlüsselbund: Geheimnis nur über stdin', async () => {
  const calls = []; let stored = null;
  const kc = s.macKeychain(async (cmd, args, input) => {
    calls.push({ cmd, args, input });
    if (args[0] === '-i') { stored = 'ge"h\\eim'; return { code: 0, stdout: '' }; }
    return stored == null ? { code: 44, stdout: '' } : { code: 0, stdout: stored + '\n' };
  });
  assert.equal(await kc.get('garmin'), null);
  await kc.set('garmin', 'ge"h\\eim');
  assert.ok(calls.every(c => !c.args.join(' ').includes('eim')));
  assert.equal(calls[1].input, 'add-generic-password -U -s "gym-tracker" -a "garmin" -w "ge\\"h\\\\eim"\n');
  await assert.rejects(kc.set('garmin', 'anders'), /nicht geklappt/);
  assert.throws(() => s.securityLine('a', 'x\ndelete-keychain'), /Zeilenumbrüche/);
  assert.throws(() => s.securityLine('a', 'x'.repeat(5000)), /zu lang/);
});
test('Sportarten', () => {
  const m = { running: 'run', indoor_cycling: 'bike', mountain_biking: 'bike', motorcycling: 'other', indoor_rowing: 'row', resort_skiing: 'ski', water_skiing: 'other', lap_swimming: 'swim', strength_training: 'strength', hiking: 'hike', yoga: 'other' };
  for (const [k, v] of Object.entries(m)) assert.equal(s.sportOf(k), v, k);
  assert.equal(s.sportOf(undefined), 'other');
});

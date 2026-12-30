import test from 'node:test';
import assert from 'node:assert/strict';
import * as f from '../js/fach.js';

const URL_ = 'https://erfunden.supabase.co', KEY = 'sb_publishable_erfundenerTestwert';
const code = f.newCode(URL_, KEY);
const obj = { v: 1, text: 'Übung äöü', zahlen: Array.from({ length: 2000 }, (_, i) => i) };
const jwt = role => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'sig'].join('.');

test('Kopplungscode', () => {
  const p = f.parseCode('  ' + code.slice(0, 20) + ' \n ' + code.slice(20) + '\n');
  assert.equal(p.url, URL_); assert.equal(p.key, KEY); assert.equal(p.secret.length, 32);
  assert.equal(f.parseCode(f.newCode(URL_ + '/', jwt('anon'))).key, jwt('anon'), 'anon-Schlüssel enthält Punkte');
  assert.ok(f.parseCode(f.newCode('http://127.0.0.1:5000', KEY)));
  for (const bad of ['', null, 'GYM1.abc', code.replace('GYM1', 'GYM2'), code.split('.').slice(0, 3).join('.')]) assert.equal(f.parseCode(bad), null);
  for (const url of ['http://erfunden.supabase.co', 'https://boese.example', 'https://supabase.co.boese.example', 'http://192.168.0.2']) assert.throws(() => f.newCode(url, KEY), /supabase/);
  const evil = code.split('.'); evil[2] = Buffer.from('https://boese.example').toString('base64url');
  assert.equal(f.parseCode(evil.join('.')), null);
  assert.throws(() => f.newCode(URL_, 'sb_secret_erfunden123'), /geheime/); assert.throws(() => f.newCode(URL_, jwt('service_role')), /geheime/);
});
test('Verschlüsseln und zurück, gepackt', async () => {
  const s = await f.seal(code, 'daten', obj);
  assert.deepEqual(await f.open(code, 'daten', s), obj);
  assert.ok(s.length < JSON.stringify(obj).length);
  assert.notEqual(s, await f.seal(code, 'daten', obj), 'neuer IV jedes Mal');
});
test('Ohne CompressionStream', async () => {
  const C = globalThis.CompressionStream; globalThis.CompressionStream = undefined;
  try { const s = await f.seal(code, 'daten', obj); assert.deepEqual(await f.open(code, 'daten', s), obj); } finally { globalThis.CompressionStream = C; }
});
test('Falscher Code, Veränderung, falsches Fach', async () => {
  const s = await f.seal(code, 'daten', obj);
  await assert.rejects(f.open(f.newCode(URL_, KEY), 'daten', s), /falscher Kopplungscode/);
  await assert.rejects(f.open(code, 'sicherung', s), /falscher Kopplungscode/);
  for (const i of [1, 5, 40]) { const b = Buffer.from(s, 'base64'); b[i] ^= 1; await assert.rejects(f.open(code, 'daten', b.toString('base64')), /veränderte Daten/); }
  const v = Buffer.from(s, 'base64'); v[0] = 9; await assert.rejects(f.open(code, 'daten', v.toString('base64')), /Version/);
  await assert.rejects(f.open(code, 'daten', 'AAAA'), /beschädigt/);
  const a = await f.lockerId(code, 'daten'), b = await f.lockerId(code, 'sicherung');
  assert.match(a, /^[0-9a-f]{64}$/); assert.notEqual(a, b); assert.equal(a, await f.lockerId(code, 'daten'));
  await assert.rejects(f.lockerId(code, 'anderes'), /Unbekanntes Fach/);
});
test('RPC: schreiben, lesen, Fehlertexte', async () => {
  const rows = new Map(), seen = [];
  const fake = async (url, o) => {
    seen.push({ url, o }); const b = JSON.parse(o.body);
    if (url.endsWith('gym_schreiben')) { rows.set(b.p_id, b.p_blob); return Response.json('2026-12-30T10:00:00Z'); }
    return Response.json(rows.has(b.p_id) ? { blob: rows.get(b.p_id), at: '2026-12-30T10:00:00Z' } : null);
  };
  assert.equal(await f.get(code, 'daten', fake), null);
  await f.put(code, 'daten', obj, fake);
  assert.deepEqual(await f.get(code, 'daten', fake), { obj, at: '2026-12-30T10:00:00Z' });
  assert.equal(seen[1].url, URL_ + '/rest/v1/rpc/gym_schreiben');
  assert.equal(seen[1].o.headers.apikey, KEY); assert.equal(seen[1].o.headers.Authorization, 'Bearer ' + KEY);
  assert.ok(!seen[1].o.body.includes('Übung'));
  const answer = (status, body) => async () => new Response(body, { status });
  await assert.rejects(f.get(code, 'daten', async () => { throw new TypeError('x'); }), /Kein Netz/);
  await assert.rejects(f.get(code, 'daten', answer(404, '{"code":"PGRST202"}')), /nicht eingerichtet/);
  await assert.rejects(f.get(code, 'daten', answer(540, 'x')), /pausiert/);
  await assert.rejects(f.get(code, 'daten', answer(401, '{}')), /Schlüssel/);
  await assert.rejects(f.put(code, 'daten', obj, answer(400, '{"message":"Fach voll"}')), /belegt/);
  await assert.rejects(f.put(code, 'daten', obj, answer(500, 'x')), /500/);
});
test('Zu groß und Zeitüberschreitung', async t => {
  const big = { x: Buffer.from(crypto.getRandomValues(new Uint8Array(65536))).toString('base64').repeat(1), y: [] };
  for (let i = 0; i < 24; i++) big.y.push(Buffer.from(crypto.getRandomValues(new Uint8Array(60000))).toString('base64'));
  await assert.rejects(f.put(code, 'daten', big, async () => assert.fail('nicht senden')), /zu groß/);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hang = (url, o) => new Promise((_, no) => { o.signal.addEventListener('abort', () => no(new Error('abort'))); queueMicrotask(() => t.mock.timers.tick(12_000)); });
  await assert.rejects(f.put(code, 'daten', {}, hang), /Zeit abgelaufen/);
});

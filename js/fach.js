// Verschlüsseltes „Fach“ für eine Person: läuft in Safari und Node 24, nur WebCrypto.
// Der Server sieht nur eine zufällig wirkende Kennung und Geheimtext.
const VERSION = 1, SLOTS = ['daten', 'sicherung'], MAX = 1_500_000, TIMEOUT = 12_000;
const enc = new TextEncoder(), dec = new TextDecoder();

const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = bytes => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

// Nur Supabase (https) oder der eigene Rechner für Tests.
function cleanUrl(url) {
  try {
    const u = new URL(String(url).trim());
    if (u.username || u.password) return null;
    const ok = (u.protocol === 'https:' && u.hostname.endsWith('.supabase.co')) || (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname));
    return ok ? u.origin : null;
  } catch { return null; }
}
// Geheime Server-Schlüssel dürfen nie in den Kopplungscode, er landet auf dem Handy.
export function isSecretKey(key) {
  if (/^sb_secret_/.test(key)) return true;
  const p = String(key).split('.'); if (p.length !== 3) return false;
  try { return JSON.parse(dec.decode(unb64url(p[1]))).role === 'service_role'; } catch { return false; }
}
const validKey = k => /^[A-Za-z0-9._-]{8,}$/.test(k) && !isSecretKey(k);

export function newCode(url, key) {
  const u = cleanUrl(url), k = String(key ?? '').trim();
  if (!u) throw new Error('Die Projekt-Adresse muss mit https:// beginnen und auf .supabase.co enden.');
  if (isSecretKey(k)) throw new Error('Das ist der geheime Server-Schlüssel. Nimm den „publishable“- oder „anon“-Schlüssel.');
  if (!validKey(k)) throw new Error('Der Schlüssel sieht nicht richtig aus.');
  return ['GYM1', b64url(crypto.getRandomValues(new Uint8Array(32))), b64url(enc.encode(u)), k].join('.');
}
export function parseCode(text) {
  try {
    const [tag, sec, url64, ...rest] = String(text ?? '').replace(/[\s\u200b\ufeff]/g, '').split('.');
    if (tag !== 'GYM1' || !/^[A-Za-z0-9_-]{43}$/.test(sec || '') || !/^[A-Za-z0-9_-]+$/.test(url64 || '')) return null;
    const secret = unb64url(sec), url = cleanUrl(dec.decode(unb64url(url64))), key = rest.join('.');
    return secret.length === 32 && url && validKey(key) ? { secret, url, key } : null;
  } catch { return null; }
}
function need(code, slot) {
  const c = parseCode(code);
  if (!c) throw new Error('Der Kopplungscode ist ungültig oder unvollständig.');
  if (!SLOTS.includes(slot)) throw new Error('Unbekanntes Fach: ' + slot);
  return c;
}
const hkdf = async (secret, info) => new Uint8Array(await crypto.subtle.deriveBits(
  { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) },
  await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), 256));
export const lockerId = async (code, slot) => [...await hkdf(need(code, slot).secret, 'gym/v1/id/' + slot)].map(b => b.toString(16).padStart(2, '0')).join('');
const aesKey = async (code, slot) => crypto.subtle.importKey('raw', await hkdf(need(code, slot).secret, 'gym/v1/key/' + slot), 'AES-GCM', false, ['encrypt', 'decrypt']);
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
// Version, gzip-Kennzeichen und Fachname sind mit unterschrieben.
const aad = (version, zip, slot) => Uint8Array.from([version, zip, ...enc.encode(slot)]);

// Aufbau: [Version][gzip 0/1][12 Byte IV][Geheimtext], als Base64.
export async function seal(code, slot, obj) {
  const key = await aesKey(code, slot);
  let data = enc.encode(JSON.stringify(obj)), zip = 0;
  if (typeof CompressionStream === 'function') { data = await through(data, new CompressionStream('gzip')); zip = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(VERSION, zip, slot) }, key, data));
  const out = new Uint8Array(14 + ct.length); out.set([VERSION, zip]); out.set(iv, 2); out.set(ct, 14);
  return b64(out);
}
export async function open(code, slot, str) {
  const key = await aesKey(code, slot);
  let bytes; try { bytes = unb64(str); } catch { throw new Error('Die Daten im Fach sind beschädigt.'); }
  if (bytes.length < 30) throw new Error('Die Daten im Fach sind beschädigt.');
  if (bytes[0] !== VERSION) throw new Error('Die Daten stammen aus einer anderen Version. Aktualisiere die App und den Mac.');
  let data;
  try { data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(2, 14), additionalData: aad(bytes[0], bytes[1], slot) }, key, bytes.subarray(14))); }
  catch { throw new Error('Entschlüsseln ging nicht: falscher Kopplungscode oder veränderte Daten.'); }
  if (bytes[1]) {
    if (typeof DecompressionStream !== 'function') throw new Error('Dieser Browser ist zu alt, um die Daten zu entpacken.');
    data = await through(data, new DecompressionStream('gzip'));
  }
  return JSON.parse(dec.decode(data));
}

async function rpc(code, fn, body, fetchImpl) {
  const c = parseCode(code), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), TIMEOUT);
  let res, text;
  try {
    res = await fetchImpl(`${c.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    text = await res.text();
  } catch {
    throw new Error(ctl.signal.aborted ? 'Das Fach antwortet nicht (Zeit abgelaufen). Versuch es später noch einmal.' : 'Kein Netz oder das Projekt ist nicht erreichbar.');
  } finally { clearTimeout(t); }
  let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
  if (res.ok) return json;
  if (res.status === 540 || /paused/i.test(text)) throw new Error('Das Supabase-Projekt ist pausiert. Öffne supabase.com und starte es wieder.');
  if (res.status === 404) throw new Error('Das Fach ist nicht eingerichtet. Füge sync/schema.sql im SQL-Editor ein.');
  if (res.status === 401 || res.status === 403) throw new Error('Supabase lehnt den Schlüssel ab. Prüfe den Kopplungscode.');
  if (/fach voll/i.test(json?.message || '')) throw new Error('Alle Fächer sind belegt. Siehe sync/LIESMICH.md, „Aufräumen“.');
  throw new Error(`Das Fach meldet einen Fehler (${res.status}).`);
}
export async function put(code, slot, obj, fetchImpl = fetch) {
  need(code, slot);
  const blob = await seal(code, slot, obj);
  if (blob.length > MAX) throw new Error('Die Daten sind zu groß für das Fach.');
  // „daten“ verfällt nach 7 Tagen ohne neuen Abgleich, „sicherung“ bleibt.
  return rpc(code, 'gym_schreiben', { p_id: await lockerId(code, slot), p_blob: blob, ...(slot === 'daten' ? { p_tage: 7 } : {}) }, fetchImpl);
}
export async function get(code, slot, fetchImpl = fetch) {
  need(code, slot);
  const r = await rpc(code, 'gym_lesen', { p_id: await lockerId(code, slot) }, fetchImpl);
  return r && r.blob ? { obj: await open(code, slot, r.blob), at: r.at } : null;
}

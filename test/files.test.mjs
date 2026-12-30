// Alle Testdaten sind erfunden
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { readFile } from '../js/files.js';
import { iso } from '../js/calc.js';

const enc = s => new TextEncoder().encode(s);
const read = (name, x) => readFile(name, typeof x === 'string' ? enc(x) : x);

/* ---------- kleiner FIT-Schreiber ---------- */
const BASE = { enum: [0x00, 1], u8: [0x02, 1], u16: [0x84, 2], u32: [0x86, 4] };
const bytesOf = (v, size, big) => { const b = Array.from({ length: size }, (_, i) => Math.floor(v / 256 ** i) % 256); return big ? b.reverse() : b; };
const def = (local, global, fields, { big = false, dev = [] } = {}) => [0x40 | (dev.length ? 0x20 : 0) | local, 0, big ? 1 : 0, ...bytesOf(global, 2, big), fields.length,
  ...fields.flatMap(([num, type]) => [num, BASE[type][1], BASE[type][0]]), ...(dev.length ? [dev.length, ...dev.flatMap(size => [0, size, 0])] : [])];
const row = (head, fields, values, big = false, dev = []) => [head, ...fields.flatMap(([, type], i) => bytesOf(values[i] ?? 256 ** BASE[type][1] - 1, BASE[type][1], big)), ...dev];
const fit = (body, { head = 14 } = {}) => new Uint8Array([head, 0x20, 0, 0, ...bytesOf(body.length, 4), ...enc('.FIT'), ...(head === 14 ? [0, 0] : []), ...body, 0, 0]);

const T0 = Date.UTC(2027, 0, 5, 11, 0, 0) / 1000 - 631065600;
const FILE_ID = [[0, 'enum']];
const SESSION = [[253, 'u32'], [2, 'u32'], [5, 'enum'], [6, 'enum'], [7, 'u32'], [8, 'u32'], [9, 'u32'], [16, 'u8'], [17, 'u8']];
const RECORD = [[253, 'u32'], [3, 'u8'], [5, 'u32']];
const sessionFile = ({ big = false, sport = 1, sub = 0, hr = 150, hrMax = 180, head = 14, dev = [] } = {}) => fit([
  ...def(0, 0, FILE_ID, { big }), ...row(0, FILE_ID, [4], big),
  ...def(1, 18, SESSION, { big, dev }), ...row(1, SESSION, [T0 + 1900, T0, sport, sub, 1900000, 1800000, 500000, hr, hrMax], big, dev.flatMap(n => Array(n).fill(7)))], { head });

test('FIT: beide Byte-Reihenfolgen, 12er und 14er Kopf, Entwicklerfelder', async () => {
  for (const o of [{}, { big: true }, { head: 12 }, { dev: [2, 4] }, { big: true, dev: [3] }]) {
    const r = await read('a.fit', sessionFile(o));
    assert.equal(r.kind, 'activities'); assert.equal(r.skipped, 0); assert.equal(r.note, undefined);
    assert.deepEqual(r.activities[0], { id: 'f-2027-01-05T11:00-1800', src: 'datei', date: iso(new Date('2027-01-05T11:00:00Z')), start: '2027-01-05T11:00:00.000Z', sport: 'run', name: 'Laufen', sec: 1800, m: 5000, hr: 150, hrMax: 180 });
  }
});
test('FIT: Sportarten, ungültige Werte, verkettete Dateien', async () => {
  const names = async (sport, sub) => (await read('a', sessionFile({ sport, sub }))).activities[0];
  assert.equal((await names(2, 0)).name, 'Rad'); assert.equal((await names(4, 14)).name, 'Rudern'); assert.equal((await names(10, 20)).sport, 'strength');
  assert.equal((await names(12, 25)).name, 'SkiErg'); assert.equal((await names(12, 0)).name, 'Training'); assert.equal((await names(0, 0)).sport, 'other');
  const bad = (await read('a', sessionFile({ hr: 255, hrMax: 255 }))).activities[0];
  assert.equal(bad.hr, null); assert.equal(bad.hrMax, null);
  const two = new Uint8Array([...sessionFile(), ...sessionFile({ sport: 2 })].slice());
  assert.equal((await read('a', two)).activities.length, 1, 'gleiche Kennung nur einmal');
  const other = fit([...def(1, 18, SESSION), ...row(1, SESSION, [T0 + 9000, T0 + 8000, 2, 0, 600000, 600000, null, null, null])]);
  const r = await read('a', new Uint8Array([...sessionFile(), ...other]));
  assert.deepEqual(r.activities.map(a => [a.sport, a.sec, a.m, a.hr]), [['run', 1800, 5000, 150], ['bike', 600, null, null]]);
});
test('FIT: ohne Session aus Records, komprimierte Zeitstempel mit Überlauf', async () => {
  const short = RECORD.slice(1);
  const body = [...def(0, 20, RECORD), ...row(0, RECORD, [T0 + 30, 120, 0]), ...def(1, 20, short)];
  // Zeitstempel T0+30, dann in Schritten von 20 Sekunden (läuft über die 5 Bit)
  for (let i = 1; i <= 5; i++) body.push(...row(0x80 | (1 << 5) | ((T0 + 30 + i * 20) & 0x1f), short, [120 + i * 10, i * 5000]));
  const r = await read('a.fit', fit(body));
  assert.equal(r.kind, 'activities');
  const a = r.activities[0];
  assert.equal(a.sec, 100); assert.equal(a.m, 250); assert.equal(a.hr, 145); assert.equal(a.hrMax, 170); assert.equal(a.start, '2027-01-05T11:00:30.000Z');
});
test('FIT: abgeschnitten und kaputt wirft nicht', async () => {
  const full = sessionFile();
  for (let n = 1; n < full.length; n++) await read('a.fit', full.subarray(0, n));
  const cut = await read('a.fit', full.subarray(0, full.length - 10));
  assert.equal(cut.kind, 'unknown'); assert.match(cut.note, /unvollständig/);
  const noDef = await read('a.fit', fit([0x03, 1, 2, 3]));
  assert.equal(noDef.kind, 'unknown');
  const course = await read('a.fit', fit([...def(0, 0, FILE_ID), ...row(0, FILE_ID, [6]), ...def(1, 20, RECORD), ...row(1, RECORD, [T0, 100, 0]), ...row(1, RECORD, [T0 + 60, 100, 100])]));
  assert.equal(course.kind, 'unknown', 'Strecken sind kein Training');
});

/* ---------- TCX und GPX ---------- */
const lap = (start, sec, m, hr, max, points = '') => `<Lap StartTime="${start}"><TotalTimeSeconds>${sec}</TotalTimeSeconds><DistanceMeters>${m}</DistanceMeters>${hr ? `<AverageHeartRateBpm><Value>${hr}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${max}</Value></MaximumHeartRateBpm>` : ''}<Track>${points}</Track></Lap>`;
const tp = (time, hr, m) => `<Trackpoint><Time>${time}</Time><DistanceMeters>${m}</DistanceMeters><HeartRateBpm><Value>${hr}</Value></HeartRateBpm></Trackpoint>`;
const tcx = acts => `<?xml version="1.0" encoding="UTF-8"?>\n<TrainingCenterDatabase xmlns="x"><Activities>${acts}</Activities></TrainingCenterDatabase>`;

test('TCX: Runden summiert, Puls nach Zeit gewichtet, mehrere Aktivitäten', async () => {
  const r = await read('x.tcx', tcx(
    `<Activity Sport="Running"><Id>2027-01-05T11:00:00Z</Id>${lap('2027-01-05T11:00:00Z', 600, 2000, 140, 160)}${lap('2027-01-05T11:10:00Z', 200, 700, 180, 190)}</Activity>` +
    `<Activity Sport="Other"><Id>2027-01-06T11:00:00Z</Id>${lap('2027-01-06T11:00:00Z', 60, 0, null, null, tp('2027-01-06T11:00:00Z', 100, 0) + tp('2027-01-06T11:01:00Z', 130, 0))}</Activity>`));
  assert.equal(r.kind, 'activities');
  assert.deepEqual(r.activities.map(a => [a.sport, a.sec, a.m, a.hr, a.hrMax]), [['run', 800, 2700, 150, 190], ['other', 60, null, 115, 130]]);
  assert.equal(r.activities[0].id, 'f-2027-01-05T11:00-800');
});
test('TCX mit Präfixen', async () => {
  const r = await read('x', tcx(`<Activity Sport="Biking"><Id>2027-01-05T11:00:00Z</Id>${lap('2027-01-05T11:00:00Z', 100, 900, 120, 130)}</Activity>`).replace(/<(\/?)(?=[A-Z])/g, '<$1ns3:'));
  assert.equal(r.activities[0].sport, 'bike'); assert.equal(r.activities[0].m, 900); assert.equal(r.activities[0].hr, 120);
});
test('GPX: Haversine, Puls mit beiden Präfixen, Zeit vom ersten zum letzten Punkt', async () => {
  const pt = (lat, sec, hr, ns) => `<trkpt lat="${lat}" lon='10.0'><time>2027-01-05T11:00:${String(sec).padStart(2, '0')}Z</time><extensions><${ns}:TrackPointExtension><${ns}:hr>${hr}</${ns}:hr></${ns}:TrackPointExtension></extensions></trkpt>`;
  for (const ns of ['gpxtpx', 'ns3']) {
    const r = await read('t.gpx', `<?xml version="1.0"?><gpx><!-- <trkpt> --><trk><name>Abendrunde</name><type>running</type><trkseg>${pt(50, 0, 140, ns)}${pt(50.001, 30, 150, ns)}</trkseg><trkseg>${pt(50.5, 40, 160, ns)}${pt(50.501, 50, 170, ns)}</trkseg></trk></gpx>`);
    const a = r.activities[0];
    assert.equal(a.sport, 'run'); assert.equal(a.sec, 50); assert.equal(a.m, 222, 'Lücke zwischen Abschnitten zählt nicht'); assert.equal(a.hr, 155); assert.equal(a.hrMax, 170);
  }
  const noTime = await read('t.gpx', '<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg></trk></gpx>');
  assert.equal(noTime.kind, 'unknown'); assert.equal(noTime.skipped, 1);
});

/* ---------- ZIP ---------- */
function zip(entries) {
  const le = (v, n) => bytesOf(v, n), local = [], central = [];
  let offset = 0;
  for (const { name, data, deflate } of entries) {
    const raw = Buffer.from(data), body = deflate ? deflateRawSync(raw) : raw, n = Buffer.from(name), method = deflate ? 8 : 0;
    const common = [...le(20, 2), ...le(0, 2), ...le(method, 2), ...le(0, 4), ...le(crc32(raw), 4), ...le(body.length, 4), ...le(raw.length, 4), ...le(n.length, 2), ...le(0, 2)];
    local.push(Buffer.from([...le(0x04034b50, 4), ...common]), n, body);
    central.push(Buffer.from([...le(0x02014b50, 4), ...le(20, 2), ...common, ...le(0, 2), ...le(0, 4), ...le(0, 4), ...le(offset, 4)]), n);
    offset += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central);
  return new Uint8Array(Buffer.concat([...local, dir, Buffer.from([...le(0x06054b50, 4), ...le(0, 4), ...le(entries.length, 2), ...le(entries.length, 2), ...le(dir.length, 4), ...le(offset, 4), ...le(0, 2)])]));
}
const oneTcx = tcx(`<Activity Sport="Running"><Id>2027-01-07T11:00:00Z</Id>${lap('2027-01-07T11:00:00Z', 300, 1000, 150, 160)}</Activity>`);

test('ZIP: gespeichert und gepackt, Ordner und __MACOSX ignoriert', async () => {
  const r = await read('original.zip', zip([
    { name: 'ordner/', data: '' }, { name: '__MACOSX/x.fit', data: 'Müll' },
    { name: 'ordner/a.fit', data: sessionFile(), deflate: true }, { name: 'b.tcx', data: oneTcx }]));
  assert.equal(r.kind, 'activities'); assert.equal(r.activities.length, 2); assert.equal(r.skipped, 0); assert.equal(r.note, undefined);
});
test('ZIP: Grenzen und kaputte Archive', async () => {
  const bomb = await read('b.zip', zip([{ name: 'gross.csv', data: Buffer.alloc(61 * 1024 * 1024), deflate: true }]));
  assert.equal(bomb.kind, 'unknown'); assert.match(bomb.note, /zu groß/);
  const many = await read('m.zip', zip(Array.from({ length: 205 }, (_, i) => ({ name: i + '.tcx', data: oneTcx }))));
  assert.equal(many.skipped, 5); assert.match(many.note, /200/);
  const ok = zip([{ name: 'a.tcx', data: oneTcx, deflate: true }]);
  const broken = ok.slice(); broken.fill(0xff, 36, 60);
  assert.equal((await read('k.zip', broken)).kind, 'unknown');
  assert.equal((await read('k.zip', ok.subarray(0, ok.length - 30))).kind, 'unknown');
});

/* ---------- WHOOP ---------- */
const CYCLES = 'Cycle start time,Cycle end time,Cycle timezone,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Sleep onset,Wake onset,Sleep performance %,Asleep duration (min)\r\n' +
  '2027-01-04 23:00:00,2027-01-05 22:50:00,UTC+01:00,66,52,80,11.4,2027-01-04 23:10:00,2027-01-05 07:00:00,91,430\r\n' +
  '2027-01-03 23:00:00,2027-01-04 23:00:00,UTC+01:00,,,,8.1,,,,\r\n';
const SLEEPS = 'Cycle start time,Wake onset,Sleep performance %,Asleep duration (min),Nap\n2027-01-04 23:00:00,2027-01-05 14:00:00,10,20,true\n2027-01-04 23:00:00,2027-01-05 07:00:00,50,100,false\n';
const WORKOUTS = '\uFEFFCycle start time,Workout start time,Workout end time,Duration (min),Activity name,Activity Strain,Max HR (bpm),Average HR (bpm)\n' +
  '2027-01-04 23:00:00,2027-01-05 18:00:30,2027-01-05 18:45:00,45,"Lauf, ""locker""",9.5,171,142\n';
const JOURNAL = 'Cycle start time,Cycle timezone,Question text,Answered yes,Notes\n2027-01-04 23:00:00,UTC+01:00,Kaffee?,true,\n';

test('WHOOP: ganzer Export als ZIP', async () => {
  const r = await read('my_whoop_data.zip', zip([['sleeps.csv', SLEEPS], ['journal_entries.csv', JOURNAL], ['physiological_cycles.csv', CYCLES], ['workouts.csv', WORKOUTS]].map(([name, data]) => ({ name, data, deflate: true }))));
  assert.equal(r.kind, 'whoop'); assert.equal(r.skipped, 0); assert.equal(r.note, undefined);
  assert.deepEqual(r.days['2027-01-05'], { rec: 66, rhr: 52, hrv: 80, strain: 11.4, sleep: 430, perf: 91, src: 'csv' });
  assert.equal(r.days['2027-01-04'].strain, 8.1, 'ohne Aufwachzeit zählt das Zyklusende'); assert.equal(r.days['2027-01-04'].rec, null);
  assert.deepEqual(r.workouts, [{ id: 'c-2027-01-05T18:00', start: '2027-01-05T18:00', date: '2027-01-05', name: 'Lauf, "locker"', sec: 2700, strain: 9.5, hr: 142, hrMax: 171, src: 'csv' }]);
});
test('WHOOP: deutsche Spalten mit Semikolon und Komma, Name der Datei egal', async () => {
  const r = await read('export.txt', 'Zyklusbeginn;Aufwachzeit;Erholungswert %;Ruheherzfrequenz (S/min);Herzfrequenzvariabilität (ms);Tagesbelastung;Schlafleistung %;Schlafdauer (Min.)\n04.01.2027 23:00;05.01.2027 07:00;70;50;90;12,5;88;400\n');
  assert.equal(r.kind, 'whoop'); assert.equal(r.days['2027-01-05'].strain, 12.5); assert.equal(r.days['2027-01-05'].hrv, 90); assert.equal(r.note, undefined);
  const w = await read('t.csv', 'Trainingsbeginn;Trainingsende;Dauer (Min.);Aktivität;Belastung;Max. HF;Durchschnittliche HF\n2027-01-05 18:00:00;2027-01-05 18:30:00;30;Rudern;7,2;165;140\n');
  assert.equal(w.workouts[0].sec, 1800); assert.equal(w.workouts[0].strain, 7.2); assert.equal(w.workouts[0].name, 'Rudern');
});
test('WHOOP: unbekannte Spalten werden gemeldet', async () => {
  const r = await read('x.csv', 'Zyklus-Anfang,Erholungsindex,HRV Wert\n2027-01-05 07:00:00,60,70\n');
  assert.equal(r.kind, 'unknown'); assert.match(r.note, /Zyklus-Anfang, Erholungsindex, HRV Wert/);
  const part = await read('x.csv', 'Aufwachzeit,Erholungswert,Seltsame Spalte\n2027-01-05 07:00:00,60,1\n');
  assert.equal(part.kind, 'whoop'); assert.match(part.note, /Seltsame Spalte/);
  const long = await read('x.csv', 'Zyklus,' + Array.from({ length: 80 }, (_, i) => 'Spalte ' + i).join(',') + '\n1,2\n');
  assert.ok(long.note.length <= 300);
});
test('Sicherung der App', async () => {
  const text = JSON.stringify({ v: 2, log: [] }), r = await read('backup.json', text);
  assert.equal(r.kind, 'backup'); assert.equal(r.text, text);
  assert.equal((await read('b.json', '{"a":1}')).kind, 'unknown');
  assert.equal((await read('b.json', '{kaputt')).kind, 'unknown');
});
test('Müll, leere Datei, falsche Eingaben: nie ein Fehler', async () => {
  let seed = 1; const rand = () => (seed = (seed * 48271) % 2147483647) % 256;
  const inputs = [new Uint8Array(0), enc(''), enc('hallo'), enc('<html><body>x'), enc('<gpx'), enc('a,b\n1,2'), enc('<TrainingCenterDatabase><Activity>'), enc('PK\x03\x04kaputt'), null, undefined,
    ...Array.from({ length: 60 }, (_, i) => Uint8Array.from({ length: 1 + i * 37 }, rand))];
  // zufälliger Inhalt hinter gültigem FIT-Kopf
  for (let i = 0; i < 300; i++) inputs.push(fit(Array.from({ length: 80 }, rand)));
  for (const x of inputs) {
    const r = await readFile('x', x);
    assert.ok(['activities', 'unknown'].includes(r.kind));
    if (r.kind === 'unknown') assert.ok(r.note.length > 0);
  }
  assert.match((await readFile('leer', new Uint8Array(0))).note, /leer/);
});

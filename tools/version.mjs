// Setzt die Version im Service Worker aus dem Inhalt der Dateien. Vor jedem Veröffentlichen: npm run version
import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8'), files = [...sw.match(/FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(f => f !== './');
const h = createHash('sha256'); files.forEach(f => h.update(f).update(readFileSync(new URL(f, root)))); h.update(sw.replace(/'gym-[^']+'/, ''));
export const version = 'gym-' + h.digest('hex').slice(0, 10), current = sw.match(/const C = '([^']+)'/)[1];
if (process.argv[1]?.endsWith('version.mjs')) { writeFileSync(new URL('sw.js', root), sw.replace(/const C = '[^']+'/, `const C = '${version}'`)); console.log(version); }

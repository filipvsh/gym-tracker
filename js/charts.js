// Diagramme als SVG-Text. Antippen zeigt den Wert, die Tabelle steht immer darunter.
import { fmtDate, fmtNum, fmtTime, parseIso } from './calc.js';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const COL = { kraft: 'var(--glut)', cardio: 'var(--eis)', explosiv: 'var(--gold)' };

export function ticks(lo, hi, time = false, n = 3) {
  if (hi <= lo) hi = lo + (time ? 10 : 1);
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
  const steps = time ? [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600] : [1, 2, 2.5, 5, 10].map(x => x * p);
  const st = steps.find(s => s >= raw) || steps[steps.length - 1], out = [];
  for (let v = Math.floor(lo / st) * st; v < hi + st * 0.999; v += st) out.push(+v.toFixed(6));
  return out;
}
const table = (head, rows) => `<details class="tab"><summary>Als Tabelle</summary><table><tr>${head.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table></details>`;

// pts: [{date, v, tip}]
export function line({ pts, fmt, time = false, low = false, target = null, targetName = 'Ziel', color = 'var(--glut)', label, zero = false }) {
  const W = 340, H = 168, L = 40, R = 14, T = 16, B = 24;
  if (!pts.length) return '';
  const vs = pts.map(p => p.v).concat(target != null ? [target] : []), pad = (Math.max(...vs) - Math.min(...vs)) * 0.08 || Math.abs(vs[0]) * 0.04 || 1;
  const tk = ticks(zero ? 0 : Math.max(0, Math.min(...vs) - pad), Math.max(...vs) + pad, time), lo = tk[0], hi = tk[tk.length - 1];
  const t0 = +parseIso(pts[0].date), t1 = +parseIso(pts[pts.length - 1].date);
  const x = p => pts.length === 1 || t1 === t0 ? (L + W - R) / 2 : L + (+parseIso(p.date) - t0) / (t1 - t0) * (W - L - R);
  const y = v => low ? T + (v - lo) / (hi - lo) * (H - T - B) : H - B - (v - lo) / (hi - lo) * (H - T - B);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(p).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' '), end = pts[pts.length - 1], base = low ? T : H - B;
  const dots = pts.length <= 16 ? pts : [end], tips = pts.map(p => [+(x(p) / W).toFixed(4), `${fmtDate(p.date)} ${p.tip || fmt(p.v)}`]);
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" data-tips="${esc(JSON.stringify(tips))}">
${tk.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${esc(fmt(v, true))}</text>`).join('')}
${pts.length > 1 && zero ? `<path d="${d} L${x(end).toFixed(1)} ${base} L${x(pts[0]).toFixed(1)} ${base}Z" fill="${color}" opacity=".1"/>` : ''}
${target != null ? `<line class="ziel" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/><text class="zt" x="${L + 4}" y="${y(target) + (y(target) < T + 14 ? 13 : -5)}">${esc(targetName)} ${esc(fmt(target))}</text>` : ''}
<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
${dots.map(p => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4" fill="${color}" stroke="var(--karte)" stroke-width="2"/>`).join('')}
<line class="fadenkreuz" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/>
<text class="ax" x="${pts.length === 1 ? x(end) : L}" y="${H - 7}" ${pts.length === 1 ? 'text-anchor="middle"' : ''}>${fmtDate(pts[0].date)}</text>${t1 > t0 ? `<text class="ax" x="${W - R}" y="${H - 7}" text-anchor="end">${fmtDate(end.date)}</text>` : ''}
</svg><figcaption class="tip">${esc('Zuletzt ' + (end.tip || fmt(end.v)))}</figcaption>${table(['Datum', 'Wert'], [...pts].reverse().map(p => [fmtDate(p.date), p.tip || fmt(p.v)]))}</figure>`;
}

// Gestapelte Wochenbalken
export function stack(ws, keys, names, unit) {
  const W = 340, H = 168, L = 40, R = 6, T = 12, B = 24, max = Math.max(...ws.map(w => keys.reduce((a, k) => a + w[k], 0)), 1);
  const tk = ticks(0, max), hi = tk[tk.length - 1], slot = (W - L - R) / ws.length, bw = Math.min(20, Math.max(2, slot - 4)), y = v => H - B - v / hi * (H - T - B);
  const total = w => Math.round(keys.reduce((a, k) => a + w[k], 0));
  const bars = ws.map((w, i) => {
    let acc = 0; const cx = L + slot * i + (slot - bw) / 2, act = keys.filter(k => w[k] > 0);
    return act.map((k, j) => { const y0 = y(acc), y1 = y(acc + w[k]); acc += w[k]; const top = j === act.length - 1, gap = j ? 2 : 0, h = Math.max(1, y0 - y1 - gap), r = top ? Math.min(4, bw / 2, h) : 0; return `<path d="M${cx} ${y0 - gap}V${y0 - gap - h + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0 - gap}Z" fill="${COL[k]}"/>`; }).join('');
  }).join('');
  const tips = ws.map((w, i) => [+((L + slot * (i + 0.5)) / W).toFixed(4), `Woche ab ${fmtDate(w.week)} ${fmtNum(total(w), 0)} ${unit}${total(w) ? ' (' + keys.filter(k => w[k] > 0).map(k => names[k] + ' ' + fmtNum(w[k], 0)).join(', ') + ')' : ''}`]);
  const last = ws[ws.length - 1];
  return `<figure class="chart"><div class="leg">${keys.map(k => `<span><i style="background:${COL[k]}"></i>${names[k]}</span>`).join('')}</div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Wochen im Vergleich, ${unit}" data-tips="${esc(JSON.stringify(tips))}">
${tk.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${fmtNum(v, 1)}</text>`).join('')}${bars}<line class="fadenkreuz" y1="${T}" y2="${H - B}" x1="-9" x2="-9"/>
<text class="ax" x="${L}" y="${H - 7}">${fmtDate(ws[0].week)}</text><text class="ax" x="${W - R}" y="${H - 7}" text-anchor="end">diese Woche</text></svg>
<figcaption class="tip">Diese Woche ${fmtNum(total(last), 0)} ${unit}</figcaption>${table(['Woche ab', ...keys.map(k => names[k]), 'Summe'], [...ws].reverse().filter(w => total(w)).map(w => [fmtDate(w.week), ...keys.map(k => fmtNum(w[k], 0)), fmtNum(total(w), 0)]))}</figure>`;
}
export function hbars(rows, unit) {
  const max = Math.max(...rows.map(r => r[1]), 1);
  return `<div class="hb">${rows.map(([n, v]) => `<div><span>${esc(n)}</span><i><b style="width:${v / max * 100}%"></b></i><em>${fmtNum(v, 1)}</em></div>`).join('')}</div><p class="dim sm">${esc(unit)}</p>`;
}

// Dein Gebirge: jeder Gipfel ist eine Woche, die Höhe sind ihre Höhenmeter. Der letzte Gipfel wächst gerade.
export function gebirge(ws) {
  const W = 390, H = 210, base = 196, n = ws.length, max = Math.max(300, ...ws.map(w => w.hm)), rnd = i => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const px = i => 14 + i * (W - 44) / (n - 1), py = i => base - 8 - ws[i].hm / max * 104;
  let d = `M0 ${H}L0 ${base - 6}`; const caps = [];
  for (let i = 0; i < n; i++) {
    const x = px(i), y = py(i), prev = i ? px(i - 1) : -14, vx = (x + prev) / 2 + (rnd(i) - 0.5) * 6, vy = base - 4 - (i ? Math.min(ws[i].hm, ws[i - 1].hm) : 0) / max * 46;
    d += `L${vx.toFixed(1)} ${vy.toFixed(1)}`; const sx = vx + (x - vx) * 0.55, sy = vy + (y - vy) * (0.48 + rnd(i + 40) * 0.2);
    d += `L${sx.toFixed(1)} ${sy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
    if (ws[i].hm > max * 0.18) { const c = Math.min(20, (base - y) * 0.22), w = c * 0.55; caps.push(`<path d="M${x} ${y}l${-w} ${c}l${w * 0.5} ${-c * 0.28}l${w * 0.4} ${c * 0.4}l${w * 0.45} ${-c * 0.42}l${w * 0.55} ${c * 0.3}Z" fill="${i === n - 1 ? 'var(--schein)' : '#dfe9f7'}"/>`); }
  }
  const lx = px(n - 1), ly = py(n - 1); d += `L${W} ${base - 10}L${W} ${H}Z`;
  const far = `M0 ${H}L0 128 38 104 66 122 104 88 140 116 176 96 214 124 258 82 292 112 330 92 362 118 390 102L390 ${H}Z`;
  return `<svg class="berge" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="${far}" fill="#1c2c4c" opacity=".75"/><path d="${d}" fill="#0a1222"/>${caps.join('')}${ws[n - 1].hm ? `<circle class="puls" cx="${lx}" cy="${ly}" r="5"/><circle cx="${lx}" cy="${ly}" r="3.5" fill="var(--schein)"/>` : ''}</svg>`;
}

export function bindCharts(root) {
  const show = e => {
    const svg = e.target.closest && e.target.closest('svg[data-tips]'); if (!svg) return;
    const b = svg.getBoundingClientRect(), f = (e.clientX - b.left) / b.width, t = svg._t || (svg._t = JSON.parse(svg.dataset.tips));
    const n = t.reduce((a, p) => Math.abs(p[0] - f) < Math.abs(a[0] - f) ? p : a), k = svg.querySelector('.fadenkreuz'), x = n[0] * svg.viewBox.baseVal.width;
    k.setAttribute('x1', x); k.setAttribute('x2', x); svg.parentElement.querySelector('.tip').textContent = n[1];
  };
  root.addEventListener('pointerdown', show); root.addEventListener('pointermove', show);
}
export const fmtAxisTime = v => fmtTime(v);

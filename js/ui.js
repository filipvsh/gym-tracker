// Kleine Helfer für die Oberfläche: Text absichern, Blatt von unten, Hinweis, Symbole.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const I = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  berg: I('<path d="M2 20 9 6l4 8 2.5-4L22 20Z"/><path d="m7 10 2 2 2-2"/>'), liste: I('<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" stroke-width="3"/>'),
  form: I('<path d="M3 17l5-6 4 3 8-9"/><path d="M15 5h5v5"/>'), ziel: I('<path d="M5 21V4M5 4h13l-3 4 3 4H5"/>'), mehr: I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  x: I('<path d="M6 6l12 12M18 6 6 18"/>'), runter: I('<path d="m6 9 6 6 6-6"/>'), rechts: I('<path d="m9 6 6 6-6 6"/>'), haken: I('<path d="m5 13 4 4L19 7"/>'), plus: I('<path d="M12 5v14M5 12h14"/>'), stern: I('<path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7Z"/>'),
};
let onClose = null;
// opt.fest: schließt nur über den Knopf darin. opt.hoch: feste Höhe, damit ein Suchfeld beim Tippen oben bleibt.
export function sheet(title, html, closed, opt = {}) {
  const d = $('#sheet'); onClose = closed || null; d.dataset.fest = opt.fest ? '1' : ''; d.classList.toggle('hoch', !!opt.hoch); document.body.append($('#toast'));
  d.innerHTML = `<div class="shead"><h2>${esc(title)}</h2>${opt.fest ? '' : `<button class="rund" data-a="sheet-zu" aria-label="Schließen">${icon.x}</button>`}</div><div class="sbody">${html}</div>`;
  d.setAttribute('aria-label', title); if (!d.open) d.showModal(); $('.sbody', d).scrollTop = 0; return d;
}
// Sofort aufräumen: das close-Ereignis kommt verzögert und würde sonst ein schon neu geöffnetes Blatt leeren.
function tidy() { const d = $('#sheet'); if (d.open) return; document.body.append($('#toast')); d.innerHTML = ''; const f = onClose; onClose = null; if (f) f(); }
export function closeSheet() { const d = $('#sheet'); if (d.open) { d.close(); tidy(); } }
export function initSheet() {
  const d = $('#sheet');
  d.addEventListener('close', tidy);
  d.addEventListener('click', e => { if (e.target === d && !d.dataset.fest) closeSheet(); });
  d.addEventListener('cancel', e => { if (d.dataset.fest) e.preventDefault(); });
}
let tt = null, undo = null;
export function toast(text, action, fn) {
  const t = $('#toast'), d = $('#sheet'); (d.open ? d : document.body).append(t);
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button data-a="toast">${esc(action)}</button>` : ''}`; undo = fn || null;
  t.classList.add('an'); clearTimeout(tt); tt = setTimeout(() => { t.classList.remove('an'); undo = null; }, action ? 6000 : 2800);
}
export function toastAction() { const f = undo; undo = null; $('#toast').classList.remove('an'); if (f) f(); }

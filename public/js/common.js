// Tiện ích dùng chung: gọi API, thông báo, hộp thoại, hiển thị nội dung giàu định dạng (công thức, mã nguồn), biểu tượng SVG
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function api(url, opts = {}) {
  const o = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opts.body instanceof FormData) o.body = opts.body;
  else if (opts.body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opts.body); }
  const r = await fetch(url, o);
  let data = null;
  try { data = await r.json(); } catch { /* ignore */ }
  if (!r.ok || (data && data.error)) { const e = new Error(data?.error || `Lỗi ${r.status}`); e.status = r.status; throw e; }
  return data;
}

export function toast(msg, kind = '') {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, kind === 'err' ? 4200 : 2600);
}

export function modal(html, { wide = false, onClose } = {}) {
  const back = document.createElement('div'); back.className = 'modal-back';
  back.innerHTML = `<div class="modal panel fancy ${wide ? 'wide' : ''}">${html}</div>`;
  document.body.appendChild(back);
  const close = () => { back.remove(); onClose && onClose(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  $$('[data-close]', back).forEach(b => b.addEventListener('click', close));
  return { el: back.firstElementChild, close };
}
export function confirmBox(msg, okText = 'Đồng ý', danger = true) {
  return new Promise(res => {
    const m = modal(`<h3>Xác nhận</h3><p>${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Hủy</button><button class="btn ${danger ? 'red' : 'green'}" id="cfOk">${esc(okText)}</button></div>`, { onClose: () => res(false) });
    $('#cfOk', m.el).onclick = () => { res(true); m.close(); };
  });
}

// ---------- nội dung giàu định dạng ----------
// Hỗ trợ: ```mã nguồn```, `mã ngắn`, $công thức$, $$công thức khối$$, xuống dòng
let katexP = null;
function loadKatex() {
  if (window.katex) return Promise.resolve(window.katex);
  if (!katexP) katexP = new Promise((res) => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/katex/katex.min.css'; document.head.appendChild(l);
    const s = document.createElement('script'); s.src = '/vendor/katex/katex.min.js'; s.onload = () => res(window.katex); s.onerror = () => res(null); document.head.appendChild(s);
  });
  return katexP;
}
export function rich(text, { inline = false } = {}) {
  const src = String(text ?? '');
  const parts = [];
  let html = '';
  const re = /```(\w*)\n?([\s\S]*?)```/g; let last = 0; let m;
  while ((m = re.exec(src))) { parts.push({ t: src.slice(last, m.index) }); parts.push({ code: m[2].replace(/\n$/, '') }); last = re.lastIndex; }
  parts.push({ t: src.slice(last) });
  for (const p of parts) {
    if (p.code != null) { html += `<pre><code>${esc(p.code)}</code></pre>`; continue; }
    let s = esc(p.t);
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, f) => `<span class="math" data-d="1" data-f="${f.replace(/"/g, '&quot;')}">${f}</span>`);
    s = s.replace(/\$([^$\n]+?)\$/g, (_, f) => `<span class="math" data-f="${f.replace(/"/g, '&quot;')}">${f}</span>`);
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    if (!inline) s = s.replace(/\n/g, '<br>');
    html += s;
  }
  return html;
}
const unesc = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
export async function renderMath(root) {
  const els = $$('.math:not([data-done])', root);
  if (!els.length) return;
  const k = await loadKatex(); if (!k) return;
  els.forEach(el => { try { k.render(unesc(el.dataset.f), el, { displayMode: !!el.dataset.d, throwOnError: false }); el.dataset.done = 1; } catch { /* ignore */ } });
}
export function setRich(el, text, opts) { el.innerHTML = rich(text, opts); renderMath(el); return el; }

export function mediaHtml(m) {
  if (!m || !m.url) return '';
  const u = esc(m.url);
  if (m.type === 'audio') return `<div class="qmedia"><audio controls preload="auto" src="${u}"></audio></div>`;
  if (m.type === 'video') return `<div class="qmedia"><video controls playsinline preload="metadata" src="${u}"></video></div>`;
  return `<div class="qmedia"><img src="${u}" alt="Hình minh hoạ"></div>`;
}

// ---------- Biểu tượng SVG (không dùng emoji) ----------
const P = {
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3.5M8 21h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  settings: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.7 1l-.3 2h-4l-.3-2a7 7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7 7 0 0 1 1.7-1l.3-2h4l.3 2a7 7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  target: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
  balloon: '<path d="M12 2c4 0 7 3 7 7 0 4.5-3.6 8-7 8s-7-3.5-7-8c0-4 3-7 7-7z" fill="currentColor"/><path d="M12 17l-1.4 2h2.8z" fill="currentColor"/><path d="M12 19c0 1.5-1 2-1 3" stroke="currentColor" stroke-width="1.4" fill="none"/>',
  dart: '<path d="M4 20l9-9" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M13 11l7-7-1 5-1 1-5 1z" fill="currentColor"/><path d="M4 20l1-4 3 3z" fill="currentColor"/>',
  sword: '<path d="M14.5 3H21v6.5L10 20.5l-2-2L19 7.5V5h-2.5L5.5 16l-2-2z" fill="currentColor"/><path d="M3 18l3 3M5 21l-2-2 2.5-.5z" stroke="currentColor" stroke-width="2"/>',
  shield: '<path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z" fill="currentColor"/>',
  potion: '<path d="M9 2h6v2h-1v4.2l4.6 7.7A4 4 0 0 1 15.2 22H8.8a4 4 0 0 1-3.4-6.1L10 8.2V4H9z" fill="currentColor"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor"/>',
  egg: '<path d="M12 2c4 0 7 6.5 7 11a7 7 0 0 1-14 0c0-4.5 3-11 7-11z" fill="currentColor"/>',
  boots: '<path d="M6 3h6v9l6 3a3 3 0 0 1 3 3v2H4V3z" fill="currentColor"/>',
  chest: '<path d="M3 10h18v10H3z M3 9a6 4 0 0 1 18 0z" fill="currentColor"/><rect x="10.5" y="11" width="3" height="4" rx="1" fill="#000" opacity=".35"/>',
  coin: '<circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="2"/>',
  star: '<path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z" fill="currentColor"/>',
  heart: '<path d="M12 21s-8-5.3-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.7-8 11-8 11z" fill="currentColor"/>',
  energy: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 4l-5 8h4l-1 5 5-8h-4z" fill="currentColor"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>',
  next: '<path d="M5 4l10 8-10 8zM16 4h3v16h-3z" fill="currentColor"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  lock: '<path d="M7 10V7a5 5 0 0 1 10 0v3h1v11H6V10zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor"/>',
  unlock: '<path d="M7 10V7a5 5 0 0 1 9.6-2l-1.8.9A3 3 0 0 0 9 7v3h9v11H6V10z" fill="currentColor"/>',
  full: '<path d="M3 3h7v2H5v5H3zM14 3h7v7h-2V5h-5zM3 14h2v5h5v2H3zM19 14h2v7h-7v-2h5z" fill="currentColor"/>',
  qr: '<path d="M3 3h8v8H3zm2 2v4h4V5zM13 3h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zM13 13h3v3h-3zM18 13h3v3h-3zM13 18h3v3h-3zM18 18h3v3h-3z" fill="currentColor"/>',
  copy: '<path d="M8 8h12v13H8z M4 3h12v3H7v11H4z" fill="currentColor"/>',
  music: '<path d="M9 18a3 3 0 1 1-2-2.8V5l12-2v12a3 3 0 1 1-2-2.8V6.3L9 7.6z" fill="currentColor"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4zM16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" stroke="currentColor" stroke-width="2" fill="none"/><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2"/>',
  trophy: '<path d="M7 3h10v3h4v2a5 5 0 0 1-5 5h-.3A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A5 5 0 0 1 8.3 13H8a5 5 0 0 1-5-5V6h4zm-2 5a3 3 0 0 0 2 2.8V8zm14 0h-2v2.8A3 3 0 0 0 19 8z" fill="currentColor"/>',
  users: '<circle cx="9" cy="8" r="4" fill="currentColor"/><path d="M1 21a8 8 0 0 1 16 0z" fill="currentColor"/><circle cx="17" cy="7" r="3" fill="currentColor" opacity=".7"/><path d="M18 21a9 9 0 0 0-3-6.7A6 6 0 0 1 23 20v1z" fill="currentColor" opacity=".7"/>',
  edit: '<path d="M4 17l11-11 3 3-11 11H4zM16 5l2-2 3 3-2 2z" fill="currentColor"/>',
  trash: '<path d="M5 7h14l-1 14H6zM9 3h6l1 2h4v2H4V5h4z" fill="currentColor"/>',
  dup: '<path d="M8 8h12v13H8zM4 3h12v3H7v11H4z" fill="currentColor"/>',
  up: '<path d="M12 5l7 8h-4v6H9v-6H5z" fill="currentColor"/>',
  down: '<path d="M12 19l-7-8h4V5h6v6h4z" fill="currentColor"/>',
  plus: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="currentColor"/>',
  eye: '<path d="M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" fill="currentColor"/>',
  upload: '<path d="M12 3l6 6h-4v6h-4V9H6zM4 17h16v4H4z" fill="currentColor"/>',
  download: '<path d="M10 3h4v7h4l-6 6-6-6h4zM4 18h16v3H4z" fill="currentColor"/>',
  report: '<path d="M4 3h16v18H4zM7 15h2v3H7zm4-5h2v8h-2zm4-3h2v11h-2z" fill="currentColor"/>',
  logout: '<path d="M4 3h9v4h-2V5H6v14h5v-2h2v4H4zM15 8l5 4-5 4v-3H9v-2h6z" fill="currentColor"/>',
  flag: '<path d="M5 2h2v20H5zM8 3h11l-3 4.5 3 4.5H8z" fill="currentColor"/>',
  dragon: '<path d="M3 15c3-1 4-4 4-7 2 2 3 2 5 1l3-5 1 5 5 1-4 3 2 6-5-3-3 3-1-4z" fill="currentColor"/>',
  wand: '<path d="M3 19L15 7l2 2L5 21zM17 2l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM21 9l.6 1.4L23 11l-1.4.6L21 13l-.6-1.4L19 11l1.4-.6z" fill="currentColor"/>',
  book: '<path d="M4 4a2 2 0 0 1 2-2h14v17H6a2 2 0 0 0 0 4h14v-2H6V4z" fill="currentColor"/>',
  gift: '<path d="M3 8h18v4H3zM4 13h7v8H4zM13 13h7v8h-7zM12 8C10 4 6 4 7 6.5S12 8 12 8zm0 0c2-4 6-4 5-1.5S12 8 12 8z" fill="currentColor"/>',
  refresh: '<path d="M12 4a8 8 0 0 1 7.7 6H17l3.5 4 3.5-4h-2.3A10 10 0 1 0 19 18.6l-1.5-1.4A8 8 0 1 1 12 4z" fill="currentColor"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2 1.4 1.4 1.2-1.2a2 2 0 0 1 2.9 2.9l-3 3a2 2 0 0 1-2.9 0zM14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2-1.4-1.4-1.2 1.2a2 2 0 0 1-2.9-2.9l3-3a2 2 0 0 1 2.9 0z" fill="currentColor"/>',
  gear: '<path d="M10.3 2h3.4l.5 2.6 1.8.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.8 2.6.5v3.4l-2.6.5-.8 1.8 1.5 2.2-2.4 2.4-2.2-1.5-1.8.8-.5 2.6h-3.4l-.5-2.6-1.8-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.8L2 13.7v-3.4l2.6-.5.8-1.8-1.5-2.2 2.4-2.4 2.2 1.5 1.8-.8zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="currentColor" fill-rule="evenodd"/>',
  rocket: '<path d="M12 2c3.5 2.2 5 6 4.6 11l2.4 3-1 4-3-2H9l-3 2-1-4 2.4-3C7 8 8.5 4.2 12 2zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" fill="currentColor" fill-rule="evenodd"/><path d="M10 19h4l-2 3z" fill="#ff9b1f"/>',
  wrench: '<path d="M21 6.5a5 5 0 0 1-6.6 4.7L6 19.6a2 2 0 0 1-2.8-2.8l8.4-8.4A5 5 0 0 1 17.5 3l-3 3 .5 3 3 .5z" fill="currentColor"/>',
  film: '<path d="M3 9h18v12H3z" fill="currentColor"/><path d="M3 4.5L20 2l.6 4L3.6 8.5z" fill="currentColor"/><path d="M7 4l2 3.6M12 3.2l2 3.6M17 2.5l2 3.6" stroke="#000" stroke-opacity=".35" stroke-width="1.6"/>',
  vote: '<path d="M3 13h18v8H3z" fill="currentColor"/><path d="M7 13V4h10v9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 8.5l2 2 3.5-4" stroke="currentColor" stroke-width="2" fill="none"/>',
  camera: '<path d="M2 7h13v10H2zM15 10l7-3v10l-7-3z" fill="currentColor"/><circle cx="5" cy="4" r="2.5" fill="currentColor"/><circle cx="11" cy="4" r="2.5" fill="currentColor"/>',
  check: '<path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" fill="currentColor"/>',
  x: '<path d="M6 4.6L12 10.6l6-6L19.4 6l-6 6 6 6-1.4 1.4-6-6-6 6L4.6 18l6-6-6-6z" fill="currentColor"/>',
};
export const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

export const HERO_COLORS = { warrior: '#e8455a', mage: '#8b5cf6', archer: '#23a85d', guardian: '#2f86e8', healer: '#f472b6', dragon: '#f59e0b' };
export const LEVEL_NAMES = { 1: 'Nhận biết', 2: 'Thông hiểu', 3: 'Vận dụng' };
export const TYPE_NAMES = { keyword: 'Thẻ từ khóa', single: 'Trắc nghiệm 1 đáp án', multiple: 'Nhiều đáp án', truefalse: 'Đúng/Sai', short: 'Trả lời ngắn', media: 'Âm thanh/Video' };
export const fmtTime = (t) => new Date(t).toLocaleString('vi-VN');
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export function copyText(t) { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t); const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); return Promise.resolve(); }

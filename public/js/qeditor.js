// Trình soạn thẻ từ khóa (Mật Ngữ Cấm) và các dạng câu hỏi nguồn (để chuyển thành thẻ), có tải lên hình ảnh, đoạn mã, công thức và kiểm tra từ cấm trực tiếp
import { $, $$, esc, api, toast, modal, icon, TYPE_NAMES } from './common.js';
import { renderAnswerUI, questionHeader } from './qrender.js';
import { renderMath, rich, mediaHtml } from './common.js';
import { MODES, MODE_KEYS, findBanned, bannedList, hasBadWords, wordCount, cardFits } from './shared/taboo.mjs';

const DEFAULTS = {
  keyword: () => ({ word: '', alts: [], banned: ['', '', '', ''], hint: '', code: '', mode: '' }),
  spot: () => ({ headline: '', code: false, typing: false, caseSensitive: false, distractors: [] }),
  verify: () => ({ verdict: false, evidence: [{ text: '', good: true }, { text: '', good: false }, { text: '', good: true }] }),
  single: () => ({ options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], correct: 0 }),
  media: () => ({ options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], correct: 0 }),
  multiple: () => ({ options: [{ text: '' }, { text: '' }, { text: '' }, { text: '' }], correct: [0] }),
  truefalse: () => ({ correct: true }),
  tfgroup: () => ({ statements: [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: true }, { text: '', correct: false }] }),
  short: () => ({ accepted: [''], caseSensitive: false }),
  fill: () => ({ caseSensitive: false }),
  match: () => ({ pairs: [{ left: '', right: '' }, { left: '', right: '' }, { left: '', right: '' }] }),
  dragdrop: () => ({ categories: ['Nhóm 1', 'Nhóm 2'], items: [{ text: '', cat: 0 }, { text: '', cat: 1 }, { text: '', cat: 0 }] }),
  order: () => ({ items: ['', '', '', ''] }),
  hotspot: () => ({ regions: [], aspect: 0.75 }),
  essay: () => ({ rubric: '', maxWords: 0 }),
};

// Phát hiện lỗi: "Python dùng hàm [[input() => print()|print]] để hiển thị" (giống server/questions.js)
export function parseSpot(text) {
  const errors = []; let shown = ''; const re = /\[\[([\s\S]*?)=>([\s\S]*?)\]\]/g; let last = 0, m; const spans = [];
  while ((m = re.exec(text || ''))) {
    shown += text.slice(last, m.index);
    const wrong = m[1].trim(); const right = m[2].split('|').map(x => x.trim()).filter(Boolean);
    spans.push({ from: shown.length, to: shown.length + wrong.length }); errors.push({ wrong, right }); shown += wrong; last = m.index + m[0].length;
  }
  shown += (text || '').slice(last);
  const tokens = []; const wre = /\S+/g; let w;
  while ((w = wre.exec(shown))) tokens.push({ text: w[0], at: w.index, end: w.index + w[0].length, err: -1 });
  tokens.forEach(t => { spans.forEach((sp, k) => { if (t.at < sp.to && t.end > sp.from) t.err = k; }); });
  return { shown, tokens, errors, corrected: (text || '').replace(re, (_, a, b) => b.split('|')[0].trim()) };
}

async function upload(file) {
  const fd = new FormData(); fd.append('file', file);
  return api('/api/upload', { method: 'POST', body: fd });
}

// Bản xem trước phía máy khách (mô phỏng phiên bản đã ẩn đáp án)
export function previewSanitize(q) {
  const d = q.data; const base = { type: q.type, level: q.level, points: q.points, time_limit: q.time_limit, text: d.text, media: d.media };
  const ids = (n, p) => [...Array(n).keys()].map(i => `${p}${i}`);
  switch (q.type) {
    case 'single': case 'multiple': case 'media': base.options = d.options.map((o, i) => ({ id: 'o' + i, text: o.text, image: o.image })); base.selectCount = Array.isArray(d.correct) ? d.correct.length : 1; break;
    case 'tfgroup': base.statements = d.statements.map(s => s.text); break;
    case 'fill': { let n = 0; base.text = d.text.replace(/\[([^\[\]]+)\]/g, () => `{{${n++}}}`); base.blankCount = n; break; }
    case 'match': base.lefts = d.pairs.map((p, i) => ({ id: 'L' + i, text: p.left })); base.rights = d.pairs.map((p, i) => ({ id: 'R' + i, text: p.right })).sort(() => Math.random() - 0.5); break;
    case 'dragdrop': base.categories = d.categories; base.items = d.items.map((it, i) => ({ id: 'I' + i, text: it.text })).sort(() => Math.random() - 0.5); break;
    case 'order': base.items = d.items.map((t, i) => ({ id: 'O' + i, text: t })).sort(() => Math.random() - 0.5); break;
    case 'hotspot': base.aspect = d.aspect; break;
    case 'essay': base.maxWords = d.maxWords; break;
    case 'spot': {
      const p = parseSpot(d.text); const parts = []; let pos = 0;
      p.tokens.forEach((t, i) => { if (t.at > pos) parts.push({ s: p.shown.slice(pos, t.at) }); parts.push({ id: 'W' + i, w: t.text }); pos = t.end; });
      if (pos < p.shown.length) parts.push({ s: p.shown.slice(pos) });
      base.text = d.headline || ''; base.parts = parts; base.errorCount = p.errors.length; base.code = !!d.code; base.typing = !!d.typing;
      if (!d.typing) base.fixes = [...p.errors.map(e => e.right[0]), ...(d.distractors || [])].map((f, i) => ({ id: 'F' + i, text: f })).sort(() => Math.random() - 0.5);
      break;
    }
    case 'verify': base.evidence = d.evidence.map((e, i) => ({ id: 'E' + i, text: e.text })).sort(() => Math.random() - 0.5); base.goodCount = d.evidence.filter(e => e.good).length; break;
  }
  ids; return base;
}
function previewReveal(q) {
  const d = q.data;
  switch (q.type) {
    case 'single': case 'media': return { correct: ['o' + d.correct] };
    case 'multiple': return { correct: d.correct.map(i => 'o' + i) };
    case 'truefalse': return { correct: d.correct };
    case 'tfgroup': return { correct: d.statements.map(s => s.correct) };
    case 'short': return { correct: d.accepted };
    case 'fill': return { correct: [...d.text.matchAll(/\[([^\[\]]+)\]/g)].map(m => m[1].split('|')) };
    case 'match': return { correct: d.pairs.map((_, i) => ['L' + i, 'R' + i]), pairs: d.pairs };
    case 'dragdrop': return { correct: Object.fromEntries(d.items.map((it, i) => ['I' + i, it.cat])) };
    case 'order': return { correct: d.items.map((_, i) => 'O' + i), items: d.items };
    case 'hotspot': return { correct: d.regions };
    case 'spot': { const p = parseSpot(d.text); return { correct: p.errors.map((e, k) => ({ words: p.tokens.map((t, i) => t.err === k ? 'W' + i : null).filter(Boolean), fix: 'F' + k, wrong: e.wrong, right: e.right[0] })), corrected: p.corrected }; }
    case 'verify': return { correct: { verdict: d.verdict, evidence: d.evidence.map((e, i) => e.good ? 'E' + i : null).filter(Boolean) } };
    default: return {};
  }
}
export function showPreview(q) {
  if (q.type === 'keyword') return previewCard(q);
  const m = modal(`<header><h2>Xem trước câu hỏi</h2><button class="btn sm ghost" data-close>Đóng</button></header><div class="row small muted" style="margin-bottom:8px"><span class="badge l${q.level}">${['', 'Nhận biết', 'Thông hiểu', 'Vận dụng'][q.level]}</span><span class="badge">${TYPE_NAMES[q.type]}</span><span class="badge">${q.time_limit} giây</span><span class="badge gold">${q.points} điểm</span></div><div id="pvHead"></div><div id="pvBox"></div><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn green" id="pvReveal">Hiện đáp án</button></div><div id="pvExp"></div>`, { wide: true });
  const sq = previewSanitize(q);
  $('#pvHead', m.el).innerHTML = q.type === 'hotspot' ? `<div class="q-text rich">${esc(q.data.text)}</div>` : questionHeader(sq); renderMath($('#pvHead', m.el));
  const ui = renderAnswerUI($('#pvBox', m.el), sq);
  $('#pvReveal', m.el).onclick = () => { ui.lock(); ui.reveal(previewReveal(q)); if (q.data.explanation) { $('#pvExp', m.el).innerHTML = `<div class="explain"><b>Giải thích:</b> ${esc(q.data.explanation)}</div>`; } };
}

// xem trước thẻ: đúng như màn hình người gợi ý nhìn thấy
function previewCard(q) {
  const d = q.data; const M = MODES[d.mode] || MODES.taboo;
  const fits = MODE_KEYS.filter(k => cardFits(d, k) && (!d.mode || d.mode === k));
  const m = modal(`<header><h2>Xem trước thẻ từ khóa</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <p class="muted small">Màn hình của <b>người gợi ý</b>. Đồng đội KHÔNG bao giờ thấy thẻ này – chỉ thấy lời gợi ý.</p>
    <div class="secret-card" style="--mc:${M.color}"><div class="sc-top">${icon('lock')} Từ khóa bí mật</div><div class="sc-word">${esc(d.word || d.text || '')}</div>
      ${d.media?.type === 'image' ? `<div class="sc-media">${mediaHtml(d.media)}</div>` : ''}${d.code ? `<pre class="sc-code"><code>${esc(d.code)}</code></pre>` : ''}
      ${(d.banned || []).length ? `<div class="sc-ban"><small>TỪ CẤM</small>${d.banned.map(b => `<span class="ban-chip">${esc(b)}</span>`).join('')}</div>` : ''}</div>
    <div class="small" style="margin-top:10px">Dùng được cho chế độ: ${fits.map(k => `<span class="badge" style="background:${MODES[k].color}">${MODES[k].name}</span>`).join(' ') || '<b>chưa có</b>'}</div>
    ${(d.alts || []).length ? `<div class="small">Đáp án tương đương: <b>${d.alts.map(esc).join(', ')}</b></div>` : ''}
    ${d.explanation ? `<div class="explain"><b>Giải thích khi công bố:</b> ${rich(d.explanation)}</div>` : ''}`, { wide: true });
  renderMath(m.el);
}

// ---------- trình soạn ----------
export function openEditor({ question = null, setId, onSaved }) {
  let q = question ? JSON.parse(JSON.stringify(question)) : { type: 'keyword', level: 1, points: 100, time_limit: 60, data: { text: '', explanation: '', media: null, partial: true, shuffle: true, ...DEFAULTS.keyword() } };
  if (q.type === 'keyword') { q.data = { ...DEFAULTS.keyword(), ...q.data }; while (q.data.banned.length < 4) q.data.banned.push(''); }
  const m = modal(`<header><h2>${question ? (question.type === 'keyword' ? 'Sửa thẻ từ khóa' : 'Sửa câu hỏi nguồn') : 'Thêm thẻ từ khóa'}</h2><button class="btn sm ghost" data-close>Đóng</button></header><div id="edBody"></div>
    <div class="row" style="justify-content:flex-end;margin-top:14px;position:sticky;bottom:-18px;background:rgba(34,17,80,.97);padding:10px 0"><button class="btn ghost" id="edPrev">${icon('eye')} Xem trước</button><button class="btn ghost" data-close>Hủy</button><button class="btn green" id="edSave">${icon('check')} Lưu</button></div>`, { wide: true });
  const body = $('#edBody', m.el);

  const draw = () => {
    const d = q.data; const t = q.type;
    body.innerHTML = `
      <div class="grid3">
        <div><label class="f">Dạng câu hỏi</label><select class="input" id="eType">${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label class="f">Mức độ</label><select class="input" id="eLevel"><option value="1">Nhận biết</option><option value="2">Thông hiểu</option><option value="3">Vận dụng</option></select></div>
        <div class="row" style="gap:8px;flex-wrap:nowrap"><div class="grow"><label class="f">Thời gian (giây)</label><input class="input" type="number" id="eTime" min="5" max="3600" value="${q.time_limit}"></div><div class="grow"><label class="f">Điểm</label><input class="input" type="number" id="ePoints" min="0" max="10000" value="${q.points}"></div></div>
      </div>
      <div style="margin-top:12px" class=""><label class="f">${t === 'spot' ? 'Nội dung bản tin – đánh dấu chỗ sai bằng [[cụm sai => cụm đúng]], nhiều cách viết đúng cách nhau dấu |. Ví dụ: Nước sôi ở [[50°C => 100°C|100 độ C]].' : t === 'verify' ? 'Thông tin MC đưa tin (nhận định cần kiểm chứng)' : 'Nội dung câu hỏi'} ${t === 'fill' ? '– đặt đáp án trong ngoặc vuông, nhiều cách viết cách nhau dấu |, ví dụ: Thủ đô là [Hà Nội|Ha Noi]' : ''}</label>
        <div class="row" style="gap:6px;margin-bottom:6px"><button class="icon-btn" data-ins="math">Chèn công thức $x^2$</button><button class="icon-btn" data-ins="block">Công thức khối $$…$$</button><button class="icon-btn" data-ins="code">Chèn đoạn mã</button><button class="icon-btn" data-ins="bold">In đậm</button></div>
        <textarea class="input" id="eText" rows="4">${esc(d.text)}</textarea></div>
      <div class="row " style="margin-top:8px"><label class="f" style="margin:0">Hình ảnh / âm thanh / video ${t === 'media' ? '(bắt buộc âm thanh hoặc video)' : t === 'hotspot' ? '(bắt buộc hình ảnh)' : '(không bắt buộc)'}</label>
        <label class="btn sm ghost">${icon('upload')} Tải tệp lên<input type="file" id="eFile" accept="image/*,audio/*,video/*" hidden></label>
        <input class="input" id="eUrl" placeholder="hoặc dán đường dẫn https://..." style="flex:1;min-width:200px" value="${esc(d.media?.url || '')}">
        ${d.media ? `<button class="icon-btn danger" id="eRmMedia">${icon('trash')} Gỡ</button>` : ''}</div>
      ${d.media && t !== 'hotspot' ? `<div class="qmedia">${d.media.type === 'image' ? `<img src="${esc(d.media.url)}" style="max-height:160px">` : d.media.type === 'audio' ? `<audio controls src="${esc(d.media.url)}"></audio>` : `<video controls src="${esc(d.media.url)}" style="max-height:200px"></video>`}</div>` : ''}
      <div class="panel" style="margin-top:12px;background:rgba(0,0,0,.18)" id="eSpecific"></div>
      <div style="margin-top:12px"><label class="f">Lời giải thích / kiến thức quan trọng (hiện ở phần đính chính và khi phát sóng bản tin chuẩn)</label><textarea class="input" id="eExp" rows="2">${esc(d.explanation || '')}</textarea></div>
      <div class="row" style="margin-top:8px">${['multiple', 'tfgroup', 'fill', 'match', 'dragdrop', 'order'].includes(t) ? `<label class="check"><input type="checkbox" id="ePartial" ${d.partial !== false ? 'checked' : ''}> Chấm điểm thành phần</label>` : ''}${['single', 'multiple', 'media'].includes(t) ? `<label class="check"><input type="checkbox" id="eShuffle" ${d.shuffle !== false ? 'checked' : ''}> Xáo trộn đáp án</label>` : ''}</div>`;
    $('#eLevel', body).value = q.level;
    if (t === 'keyword') {
      $('#eText', body).closest('div').classList.add('hidden');
      $('#eExp', body).previousElementSibling.textContent = 'Giải thích (hiện cho cả đội khi công bố từ khóa và trong phần tổng kết)';
      $('#eFile', body).closest('.row').querySelector('label.f').textContent = 'Hình ảnh bí mật (cho chế độ “Hình ảnh bí mật”, không bắt buộc)';
    }
    drawSpecific();
    $('#eType', body).onchange = (e) => { collect(); const nt = e.target.value; const keep = { text: q.data.text, explanation: q.data.explanation, media: q.data.media, partial: q.data.partial, shuffle: q.data.shuffle };
      // giữ lại phương án khi đổi giữa các dạng trắc nghiệm
      const opts = q.data.options;
      q.type = nt; q.data = { ...keep, ...DEFAULTS[nt]() };
      if (opts && ['single', 'multiple', 'media'].includes(nt)) q.data.options = opts;
      if (nt === 'essay') q.time_limit = Math.max(q.time_limit, 120);
      draw(); };
    $$('[data-ins]', body).forEach(b => b.onclick = () => {
      const ta = $('#eText', body); const s = ta.selectionStart, e = ta.selectionEnd; const sel = ta.value.slice(s, e);
      const ins = { math: `$${sel || 'x^2 + 1'}$`, block: `$$${sel || '\\frac{a}{b}'}$$`, code: `\n\`\`\`\n${sel || 'print("Xin chào")'}\n\`\`\`\n`, bold: `**${sel || 'chữ đậm'}**` }[b.dataset.ins];
      ta.setRangeText(ins, s, e, 'end'); ta.focus();
    });
    $('#eFile', body).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { collect(); toast('Đang tải lên...'); const r = await upload(f); q.data.media = { type: r.type, url: r.url }; toast('Đã tải lên', 'ok'); draw(); } catch (err) { toast(err.message, 'err'); } };
    $('#eUrl', body).onchange = (e) => { collect(); const u = e.target.value.trim(); if (!u) { q.data.media = null; } else { const type = /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(u) ? 'audio' : /\.(mp4|webm|mov)(\?|$)/i.test(u) ? 'video' : 'image'; q.data.media = { type, url: u }; } draw(); };
    const rm = $('#eRmMedia', body); if (rm) rm.onclick = () => { collect(); q.data.media = null; draw(); };
  };

  const row = (inner, i, list) => `<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:nowrap" data-row="${i}">${inner}<button class="icon-btn" data-mv="${i}" title="Lên">${icon('up')}</button><button class="icon-btn danger" data-del="${i}" title="Xóa">${icon('trash')}</button></div>`;
  function drawSpecific() {
    const box = $('#eSpecific', body); const d = q.data; const t = q.type;
    const listOps = (arr, rerender) => {
      $$('[data-del]', box).forEach(b => b.onclick = () => { collect(); arr().splice(+b.dataset.del, 1); fixCorrect(); rerender(); });
      $$('[data-mv]', box).forEach(b => b.onclick = () => { collect(); const i = +b.dataset.mv; if (i > 0) { const a = arr(); [a[i - 1], a[i]] = [a[i], a[i - 1]]; fixCorrect(i); } rerender(); });
    };
    if (t === 'keyword') {
      box.innerHTML = `<div class="grid2"><div><label class="f">Từ khóa bí mật *</label><input class="input kw-word" id="kwWord" maxlength="120" value="${esc(d.word || '')}" placeholder="Ví dụ: Thuật toán"></div>
        <div><label class="f">Chế độ dành riêng</label><select class="input" id="kwMode"><option value="">Mọi chế độ phù hợp</option>${MODE_KEYS.map(k => `<option value="${k}" ${d.mode === k ? 'selected' : ''}>${MODES[k].name}</option>`).join('')}</select></div></div>
        <label class="f" style="margin-top:10px">Từ cấm (mỗi ô một từ/cụm từ – người gợi ý không được dùng; hệ thống tự cấm cả từ khóa và các tiếng của nó, kể cả viết không dấu)</label>
        <div class="kw-bans">${d.banned.map((b, i) => `<input class="input" data-ban="${i}" maxlength="60" value="${esc(b)}" placeholder="Từ cấm ${i + 1}">`).join('')}<button class="btn sm ghost" id="kwAddBan" title="Thêm từ cấm">${icon('plus')}</button></div>
        <label class="f" style="margin-top:10px">Đáp án tương đương được chấp nhận (mỗi dòng một cách viết, ví dụ từ đồng nghĩa)</label><textarea class="input" id="kwAlts" rows="2">${esc((d.alts || []).join('\n'))}</textarea>
        <label class="f" style="margin-top:10px">Đoạn mã (cho chế độ “Bí mật lập trình”: người gợi ý mô tả đoạn mã làm gì)</label><textarea class="input mono" id="kwCode" rows="4" spellcheck="false" placeholder="for i in range(3):&#10;    print(i)">${esc(d.code || '')}</textarea>
        <label class="f" style="margin-top:10px">Gợi ý mẫu (dùng khi học sinh tự luyện một mình – không chứa từ khóa)</label><input class="input" id="kwHint" maxlength="300" value="${esc(d.hint || '')}">
        <div class="kw-test panel"><label class="f">Thử một lời gợi ý như học sinh</label><div class="row" style="flex-wrap:nowrap"><input class="input grow" id="kwTry" placeholder="Gõ thử lời gợi ý, kể cả viết không dấu…"><button class="btn sm blue" id="kwTryBtn">Kiểm tra</button></div><div id="kwTryRes" class="small"></div></div>
        <div id="kwWarn" class="small" style="margin-top:8px"></div>`;
      const warn = () => {
        collect(); const w = [];
        if (!d.word.trim()) w.push('Chưa nhập từ khóa.');
        const bans = d.banned.filter(x => x.trim());
        if (bans.length < 2) w.push('Nên có ít nhất 2–4 từ cấm để lượt chơi thú vị.');
        bans.forEach(b => { if (d.word.trim() && findBanned(b, bannedList({ word: d.word, alts: [], banned: [] })).length) w.push(`Từ cấm “${b}” trùng với từ khóa – hệ thống đã tự cấm từ khóa rồi.`); });
        if (d.mode === 'image' && !(d.media && d.media.type === 'image')) w.push('Chế độ Hình ảnh bí mật cần tải lên một hình ảnh.');
        if (d.mode === 'code' && !d.code.trim()) w.push('Chế độ Bí mật lập trình cần đoạn mã.');
        if (d.hint && d.word.trim() && findBanned(d.hint, bannedList({ word: d.word, alts: d.alts, banned: [] })).length) w.push('Gợi ý mẫu đang chứa từ khóa – hãy viết lại.');
        if (!String(d.explanation || '').trim()) w.push('Nên thêm giải thích để học sinh hiểu khi công bố.');
        $('#kwWarn', box).innerHTML = w.length ? w.map(x => `<div class="warn">${esc(x)}</div>`).join('') : `<span class="ok-txt">${icon('check')} Thẻ đã sẵn sàng.</span>`;
      };
      $('#kwAddBan', box).onclick = () => { collect(); if (d.banned.length < 8) d.banned.push(''); drawSpecific(); };
      const test = () => {
        collect(); const text = $('#kwTry', box).value.trim(); const out = $('#kwTryRes', box); if (!text) { out.innerHTML = ''; return; }
        const hits = d.word.trim() ? findBanned(text, bannedList({ ...d, banned: d.banned.filter(x => x.trim()) })) : []; const bad = hasBadWords(text);
        out.innerHTML = bad ? `<span class="warn">Có từ ngữ chưa phù hợp – sẽ bị từ chối.</span>` : hits.length ? `<span class="warn">Còi! Chạm từ cấm: ${hits.map(h => `<b>${esc(h)}</b>`).join(', ')}</span>` : `<span class="ok-txt">${icon('check')} Hợp lệ (${wordCount(text)} từ)${d.mode === 'three' && wordCount(text) > 3 ? ' – nhưng chế độ Ba từ chỉ cho tối đa 3 từ' : ''}</span>`;
      };
      $('#kwTry', box).oninput = test; $('#kwTryBtn', box).onclick = test;
      box.oninput = (e) => { if (e.target.id !== 'kwTry') { clearTimeout(box._t); box._t = setTimeout(warn, 300); } };
      $('#kwMode', box).onchange = warn;
      $('#eExp', body).oninput = () => { clearTimeout(box._t); box._t = setTimeout(warn, 300); };
      warn();
    } else if (t === 'spot') {
      const p = parseSpot(d.text);
      box.innerHTML = `<div class="grid2"><div><label class="f">Tiêu đề bản tin (không bắt buộc)</label><input class="input" id="spHead" maxlength="200" value="${esc(d.headline || '')}" placeholder="Ví dụ: TIN NÓNG – Hệ Mặt Trời"></div>
        <div><label class="f">Đánh dấu nhanh: bôi đen chỗ sai trong ô nội dung, nhập cụm đúng rồi bấm nút</label><div class="row" style="gap:6px;flex-wrap:nowrap"><input class="input" id="spRight" placeholder="Cụm đúng"><button class="btn sm gold" id="spWrap">Đánh dấu chỗ sai</button></div></div></div>
        <div class="row" style="margin-top:8px"><label class="check"><input type="checkbox" id="spCode" ${d.code ? 'checked' : ''}> Đây là đoạn mã (chế độ “Lập trình lỗi”, chữ đơn cách)</label>
          <label class="check"><input type="checkbox" id="spTyping" ${d.typing ? 'checked' : ''}> Học sinh tự gõ nội dung đúng (không có thẻ kéo thả)</label>
          <label class="check"><input type="checkbox" id="spCase" ${d.caseSensitive ? 'checked' : ''}> Phân biệt chữ hoa/thường khi gõ</label></div>
        <label class="f" style="margin-top:10px">Các chỗ sai được phát hiện (${p.errors.length}/6)</label>
        ${p.errors.length ? `<ol class="sp-errs">${p.errors.map(e => `<li><del>${esc(e.wrong)}</del> → <b>${e.right.map(esc).join('</b> hoặc <b>')}</b></li>`).join('')}</ol>` : '<p class="muted small">Chưa có chỗ sai nào. Bản tin cần ít nhất một chỗ sai.</p>'}
        ${p.errors.length ? `<div class="small"><b>Bản tin sau khi sửa:</b> <span class="muted">${esc(p.corrected)}</span></div>` : ''}
        <div class="${d.typing ? 'hidden' : ''}"><label class="f" style="margin-top:10px">Thẻ gây nhiễu để kéo thả (mỗi dòng một thẻ, tối đa 8 – trông hợp lý nhưng sai)</label><textarea class="input" id="spDis" rows="2">${esc((d.distractors || []).join('\n'))}</textarea></div>`;
      $('#spWrap', box).onclick = () => {
        const ta = $('#eText', body); const a = ta.selectionStart, b = ta.selectionEnd; const sel = ta.value.slice(a, b).trim(); const right = $('#spRight', box).value.trim();
        if (!sel) return toast('Hãy bôi đen chỗ sai trong ô nội dung', 'err'); if (!right) return toast('Hãy nhập cụm đúng', 'err');
        ta.setRangeText(`[[${sel} => ${right}]]`, a, b, 'end'); collect(); drawSpecific();
      };
      ['#spCode', '#spTyping'].forEach(id => { $(id, box).onchange = () => { collect(); drawSpecific(); }; });
    } else if (t === 'verify') {
      box.innerHTML = `<label class="f">Kết luận đúng của nhận định</label><div class="row"><label class="check"><input type="radio" name="vfv" value="1" ${d.verdict ? 'checked' : ''}> Thông tin ĐÚNG</label><label class="check"><input type="radio" name="vfv" value="0" ${!d.verdict ? 'checked' : ''}> Thông tin SAI</label></div>
        <label class="f" style="margin-top:10px">Các bằng chứng – đánh dấu bằng chứng giúp kết luận (ít nhất 1 đúng, 2 bằng chứng trở lên)</label>` +
        d.evidence.map((e, i) => row(`<input type="checkbox" data-eg="${i}" ${e.good ? 'checked' : ''} style="width:22px;height:22px" title="Bằng chứng xác đáng"><input class="input" data-ev="${i}" value="${esc(e.text)}" placeholder="Bằng chứng ${i + 1}">`, i)).join('') +
        `<button class="btn sm ghost" id="addEv">${icon('plus')} Thêm bằng chứng</button>`;
      $('#addEv', box).onclick = () => { collect(); if (d.evidence.length < 8) d.evidence.push({ text: '', good: false }); drawSpecific(); };
      listOps(() => d.evidence, drawSpecific);
    } else if (['single', 'multiple', 'media'].includes(t)) {
      const multi = t === 'multiple';
      box.innerHTML = `<label class="f">Phương án trả lời – đánh dấu ${multi ? 'các' : ''} đáp án đúng</label>` + d.options.map((o, i) => row(`<input type="${multi ? 'checkbox' : 'radio'}" name="corr" data-c="${i}" ${multi ? (d.correct.includes(i) ? 'checked' : '') : d.correct === i ? 'checked' : ''} style="width:22px;height:22px;accent-color:#3ddc84"><b>${String.fromCharCode(65 + i)}</b><input class="input" data-o="${i}" value="${esc(o.text)}" placeholder="Phương án ${String.fromCharCode(65 + i)}"><label class="icon-btn" title="Ảnh cho phương án">${icon('upload')}<input type="file" accept="image/*" data-oimg="${i}" hidden></label>${o.image ? `<img src="${esc(o.image)}" style="height:36px;border-radius:6px">` : ''}`, i)).join('') + `<button class="btn sm ghost" id="addOpt">${icon('plus')} Thêm phương án</button>`;
      $('#addOpt', box).onclick = () => { collect(); if (d.options.length < 8) d.options.push({ text: '' }); drawSpecific(); };
      $$('[data-oimg]', box).forEach(inp => inp.onchange = async () => { const f = inp.files[0]; if (!f) return; collect(); try { const r = await upload(f); d.options[+inp.dataset.oimg].image = r.url; drawSpecific(); } catch (e) { toast(e.message, 'err'); } });
      listOps(() => d.options, drawSpecific);
    } else if (t === 'truefalse') {
      box.innerHTML = `<label class="f">Đáp án đúng</label><div class="row"><label class="check"><input type="radio" name="tf" value="1" ${d.correct ? 'checked' : ''}> Đúng</label><label class="check"><input type="radio" name="tf" value="0" ${!d.correct ? 'checked' : ''}> Sai</label></div>`;
    } else if (t === 'tfgroup') {
      box.innerHTML = `<label class="f">Các nhận định – chọn Đúng/Sai cho từng nhận định</label>` + d.statements.map((s, i) => row(`<b>${String.fromCharCode(97 + i)})</b><input class="input" data-s="${i}" value="${esc(s.text)}" placeholder="Nhận định ${i + 1}"><select class="input" data-sc="${i}" style="width:90px"><option value="1" ${s.correct ? 'selected' : ''}>Đúng</option><option value="0" ${!s.correct ? 'selected' : ''}>Sai</option></select>`, i)).join('') + `<button class="btn sm ghost" id="addSt">${icon('plus')} Thêm nhận định</button>`;
      $('#addSt', box).onclick = () => { collect(); d.statements.push({ text: '', correct: true }); drawSpecific(); };
      listOps(() => d.statements, drawSpecific);
    } else if (t === 'short') {
      box.innerHTML = `<label class="f">Các đáp án được chấp nhận (mỗi dòng một cách viết)</label><textarea class="input" id="eAcc" rows="3">${esc(d.accepted.join('\n'))}</textarea><label class="check" style="margin-top:6px"><input type="checkbox" id="eCase" ${d.caseSensitive ? 'checked' : ''}> Phân biệt chữ hoa/thường</label><p class="muted small">Số thập phân viết dấu phẩy hay dấu chấm đều được chấp nhận; khoảng trắng thừa được bỏ qua.</p>`;
    } else if (t === 'fill') {
      const blanks = [...(d.text || '').matchAll(/\[([^\[\]]+)\]/g)].map(x => x[1]);
      box.innerHTML = `<label class="f">Các chỗ trống được phát hiện</label>${blanks.length ? blanks.map((b, i) => `<div><span class="badge gold">(${i + 1})</span> ${b.split('|').map(esc).join(' <span class="muted">hoặc</span> ')}</div>`).join('') : '<p class="muted">Chưa có chỗ trống. Hãy viết đáp án trong ngoặc vuông ngay trong nội dung câu hỏi.</p>'}<label class="check" style="margin-top:6px"><input type="checkbox" id="eCase" ${d.caseSensitive ? 'checked' : ''}> Phân biệt chữ hoa/thường</label>`;
    } else if (t === 'match') {
      box.innerHTML = `<label class="f">Các cặp tương ứng (vế phải sẽ được xáo trộn khi chơi)</label>` + d.pairs.map((p, i) => row(`<input class="input" data-pl="${i}" value="${esc(p.left)}" placeholder="Vế trái"><span>⟷</span><input class="input" data-pr="${i}" value="${esc(p.right)}" placeholder="Vế phải">`, i)).join('') + `<button class="btn sm ghost" id="addPair">${icon('plus')} Thêm cặp</button>`;
      $('#addPair', box).onclick = () => { collect(); d.pairs.push({ left: '', right: '' }); drawSpecific(); };
      listOps(() => d.pairs, drawSpecific);
    } else if (t === 'dragdrop') {
      box.innerHTML = `<label class="f">Các nhóm (vùng thả)</label>` + d.categories.map((c, i) => row(`<input class="input" data-cat="${i}" value="${esc(c)}">`, 'c' + i)).join('').replace(/data-mv="c\d+"[^>]*>.*?<\/button>/g, m => m) + `<button class="btn sm ghost" id="addCat">${icon('plus')} Thêm nhóm</button>
        <label class="f" style="margin-top:12px">Các mục kéo thả và nhóm đúng</label>` + d.items.map((it, i) => row(`<input class="input" data-it="${i}" value="${esc(it.text)}" placeholder="Mục ${i + 1}"><select class="input" data-itc="${i}" style="width:180px">${d.categories.map((c, ci) => `<option value="${ci}" ${it.cat === ci ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`, i)).join('') + `<button class="btn sm ghost" id="addIt">${icon('plus')} Thêm mục</button>`;
      $('#addCat', box).onclick = () => { collect(); d.categories.push(`Nhóm ${d.categories.length + 1}`); drawSpecific(); };
      $('#addIt', box).onclick = () => { collect(); d.items.push({ text: '', cat: 0 }); drawSpecific(); };
      $$('[data-del]', box).forEach(b => b.onclick = () => { collect(); const k = b.dataset.del; if (k.startsWith('c')) { const ci = +k.slice(1); if (d.categories.length <= 2) return toast('Cần ít nhất 2 nhóm', 'err'); d.categories.splice(ci, 1); d.items.forEach(it => { if (it.cat === ci) it.cat = 0; else if (it.cat > ci) it.cat--; }); } else d.items.splice(+k, 1); drawSpecific(); });
      $$('[data-mv]', box).forEach(b => b.onclick = () => { collect(); const k = b.dataset.mv; if (!k.startsWith('c')) { const i = +k; if (i > 0) [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; } drawSpecific(); });
    } else if (t === 'order') {
      box.innerHTML = `<label class="f">Các mục theo ĐÚNG thứ tự (hệ thống tự xáo trộn khi chơi)</label>` + d.items.map((it, i) => row(`<span class="badge gold">${i + 1}</span><input class="input" data-ord="${i}" value="${esc(it)}">`, i)).join('') + `<button class="btn sm ghost" id="addOrd">${icon('plus')} Thêm mục</button>`;
      $('#addOrd', box).onclick = () => { collect(); d.items.push(''); drawSpecific(); };
      listOps(() => d.items, drawSpecific);
    } else if (t === 'hotspot') {
      if (!d.media || d.media.type !== 'image') { box.innerHTML = '<p class="muted">Hãy tải lên một hình ảnh ở phía trên, sau đó bấm vào hình để đánh dấu các vùng đúng.</p>'; return; }
      box.innerHTML = `<label class="f">Bấm lên hình để thêm vùng đúng. Bán kính vùng: <input type="range" id="hsR" min="2" max="25" value="8"> <span id="hsRv">8</span>%</label>
        <div class="center"><div class="hotspot-wrap" id="hsW"><img src="${esc(d.media.url)}" id="hsImg" draggable="false"></div></div>
        <div id="hsList" class="row" style="margin-top:8px"></div>`;
      const w = $('#hsW', box); const img = $('#hsImg', box);
      const paint = () => { $$('.hotspot-region', w).forEach(x => x.remove()); d.regions.forEach(r => { const el = document.createElement('div'); el.className = 'hotspot-region'; Object.assign(el.style, { left: r.x + '%', top: r.y + '%', width: r.r * 2 + '%', aspectRatio: '1' }); w.appendChild(el); }); $('#hsList', box).innerHTML = d.regions.map((r, i) => `<span class="badge">Vùng ${i + 1} (${Math.round(r.x)}%, ${Math.round(r.y)}%) <span style="cursor:pointer" data-rr="${i}">${icon('x', 'ico')}</span></span>`).join(''); $$('[data-rr]', box).forEach(b => b.onclick = () => { d.regions.splice(+b.dataset.rr, 1); paint(); }); };
      img.onload = () => { d.aspect = img.naturalHeight / img.naturalWidth; };
      $('#hsR', box).oninput = (e) => { $('#hsRv', box).textContent = e.target.value; };
      w.onclick = (e) => { const r = w.getBoundingClientRect(); d.regions.push({ x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100, r: +$('#hsR', box).value }); paint(); };
      paint();
    } else if (t === 'essay') {
      box.innerHTML = `<label class="f">Tiêu chí / hướng dẫn chấm (chỉ giáo viên xem)</label><textarea class="input" id="eRubric" rows="3">${esc(d.rubric || '')}</textarea><label class="f" style="margin-top:8px">Giới hạn số từ (0 = không giới hạn)</label><input class="input" type="number" id="eMaxW" min="0" value="${d.maxWords || 0}" style="width:160px"><p class="muted small">Câu tự luận không chấm tự động; học sinh vẫn nhận kinh nghiệm tham gia. Thầy cô chấm trong mục Báo cáo.</p>`;
    } else if (t === 'media') { /* handled with single */ }
  }
  function fixCorrect(swapIdx) {
    const d = q.data;
    if (q.type === 'single' || q.type === 'media') d.correct = Math.min(d.correct, d.options.length - 1);
    if (q.type === 'multiple') d.correct = d.correct.filter(i => i < d.options.length);
    void swapIdx;
  }
  function collect() {
    const d = q.data; const g = (s) => $(s, body);
    q.level = +g('#eLevel').value; q.time_limit = +g('#eTime').value || 30; q.points = +g('#ePoints').value; d.text = g('#eText').value; d.explanation = g('#eExp').value;
    if (g('#ePartial')) d.partial = g('#ePartial').checked; if (g('#eShuffle')) d.shuffle = g('#eShuffle').checked;
    const t = q.type;
    if (t === 'keyword' && g('#kwWord')) { d.word = g('#kwWord').value.trim(); d.text = d.word; d.mode = g('#kwMode').value; d.banned = $$('[data-ban]', body).map(i => i.value); d.alts = g('#kwAlts').value.split('\n').map(x => x.trim()).filter(Boolean); d.code = g('#kwCode').value.replace(/\s+$/, ''); d.hint = g('#kwHint').value.trim(); }
    if (t === 'spot' && g('#spHead')) { d.headline = g('#spHead').value; d.code = g('#spCode').checked; d.typing = g('#spTyping').checked; d.caseSensitive = g('#spCase').checked; if (g('#spDis')) d.distractors = g('#spDis').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8); }
    if (t === 'verify') { d.verdict = $$('[name=vfv]', body).find(r => r.checked)?.value === '1'; $$('[data-ev]', body).forEach(i => { d.evidence[+i.dataset.ev].text = i.value; }); $$('[data-eg]', body).forEach(c => { d.evidence[+c.dataset.eg].good = c.checked; }); }
    if (['single', 'multiple', 'media'].includes(t)) { $$('[data-o]', body).forEach(i => { d.options[+i.dataset.o].text = i.value; }); if (t === 'multiple') d.correct = $$('[data-c]', body).filter(c => c.checked).map(c => +c.dataset.c); else { const c = $$('[data-c]', body).find(c => c.checked); d.correct = c ? +c.dataset.c : 0; } }
    if (t === 'truefalse') d.correct = $$('[name=tf]', body).find(r => r.checked)?.value === '1';
    if (t === 'tfgroup') { $$('[data-s]', body).forEach(i => { d.statements[+i.dataset.s].text = i.value; }); $$('[data-sc]', body).forEach(s => { d.statements[+s.dataset.sc].correct = s.value === '1'; }); }
    if (t === 'short') { d.accepted = g('#eAcc').value.split('\n').map(s => s.trim()).filter(Boolean); d.caseSensitive = g('#eCase').checked; }
    if (t === 'fill' && g('#eCase')) d.caseSensitive = g('#eCase').checked;
    if (t === 'match') { $$('[data-pl]', body).forEach(i => { d.pairs[+i.dataset.pl].left = i.value; }); $$('[data-pr]', body).forEach(i => { d.pairs[+i.dataset.pr].right = i.value; }); }
    if (t === 'dragdrop') { $$('[data-cat]', body).forEach(i => { d.categories[+i.dataset.cat] = i.value; }); $$('[data-it]', body).forEach(i => { d.items[+i.dataset.it].text = i.value; }); $$('[data-itc]', body).forEach(s => { d.items[+s.dataset.itc].cat = +s.value; }); }
    if (t === 'order') $$('[data-ord]', body).forEach(i => { d.items[+i.dataset.ord] = i.value; });
    if (t === 'essay') { d.rubric = g('#eRubric').value; d.maxWords = +g('#eMaxW').value || 0; }
  }
  draw();
  let edT = null;
  body.addEventListener('input', (e) => { if (e.target.id === 'eText' && ['fill', 'spot'].includes(q.type)) { clearTimeout(edT); edT = setTimeout(() => { collect(); drawSpecific(); }, 350); } });
  $('#edPrev', m.el).onclick = () => { collect(); showPreview(cleaned()); };
  const cleaned = () => {
    const c = JSON.parse(JSON.stringify(q)); const d = c.data;
    if (d.options) d.options = d.options.filter(o => o.text.trim() || o.image);
    if (d.statements) d.statements = d.statements.filter(s => s.text.trim());
    if (d.pairs) d.pairs = d.pairs.filter(p => p.left.trim() && p.right.trim());
    if (c.type === 'order') d.items = d.items.filter(s => s.trim());
    if (c.type === 'dragdrop') d.items = d.items.filter(s => s.text.trim());
    if (c.type === 'verify') d.evidence = d.evidence.filter(e => e.text.trim());
    if (c.type === 'keyword') { d.banned = d.banned.map(x => x.trim()).filter(Boolean); d.text = d.word; }
    return c;
  };
  $('#edSave', m.el).onclick = async () => {
    collect(); const c = cleaned();
    try {
      const saved = question?.id ? await api(`/api/questions/${question.id}`, { method: 'PUT', body: c }) : await api(`/api/sets/${setId}/questions`, { method: 'POST', body: c });
      toast('Đã lưu câu hỏi', 'ok'); m.close(); onSaved && onSaved(saved);
    } catch (e) { toast(e.message, 'err'); }
  };
}

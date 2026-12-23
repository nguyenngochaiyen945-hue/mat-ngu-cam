// Trang quản lý của giáo viên: tài khoản, ngân hàng thẻ từ khóa (soạn, nhập Excel/CSV/Word, tạo thẻ từ câu hỏi có duyệt),
// kiểm tra bộ thẻ, tạo phòng theo đội, lịch sử và báo cáo (đánh giá riêng kiến thức và khả năng diễn đạt)
import { $, $$, esc, api, toast, modal, confirmBox, icon, rich, renderMath, TYPE_NAMES, LEVEL_NAMES, fmtTime, copyText } from './common.js';
import { openEditor, showPreview } from './qeditor.js';
import * as B from './shared/taboo.mjs';

const app = $('#app'); let me = null; let meta = null; let portraits = {};

const TYPE_DESC = { keyword: 'Từ khóa bí mật + từ cấm + đáp án tương đương + giải thích (có thể kèm hình ảnh hoặc đoạn mã)', single: 'Câu hỏi nguồn – chuyển thành thẻ: đáp án đúng trở thành từ khóa', multiple: 'Câu hỏi nguồn – chuyển thành thẻ', truefalse: 'Câu hỏi nguồn – giáo viên nhập từ khóa khi duyệt', short: 'Câu hỏi nguồn – đáp án đầu tiên là từ khóa, các đáp án khác là tương đương', media: 'Câu hỏi nguồn có âm thanh/video' };
const kwRow = (q) => q.type === 'keyword' ? `<b class="kw">${esc(q.data.word)}</b>${(q.data.banned || []).length ? ` <span class="bans">${q.data.banned.map(b => `<s>${esc(b)}</s>`).join(' ')}</span>` : ''}${q.data.alts?.length ? ` <span class="muted small">= ${q.data.alts.map(esc).join(', ')}</span>` : ''}` : rich(q.data.text || '', { inline: true });

import('./art.js').then(m => { B.AVATAR_KEYS.slice(0, 6).forEach((k, i) => { portraits[i] = m.avatarSvg(k, 120, ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d'][i]); }); if (!me) renderAuth(); }).catch(() => {});

async function boot() {
  meta = await api('/api/meta');
  try { me = await api('/api/auth/me'); } catch { me = null; }
  window.addEventListener('hashchange', route);
  route();
}
function setNav(k) { $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === k)); }
function route() {
  document.querySelectorAll('.modal-back').forEach(m => m.remove());
  if (!me) return renderAuth();
  $('#topbar').classList.remove('hidden'); $('#who').textContent = me.name;
  const h = location.hash.slice(1) || 'bo-cau-hoi'; const [page, id] = h.split('/');
  loadActive();
  if (page === 'bo' && id) { setNav('bo'); return renderSet(+id); }
  if (page === 'lich-su') { setNav('lich'); return renderHistory(); }
  if (page === 'bao-cao' && id) { setNav('lich'); return renderReport(+id); }
  if (page === 'tai-khoan') { setNav('tai'); return renderAccount(); }
  setNav('bo'); renderSets();
}
$('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.hash = ''; location.reload(); };

async function loadActive() {
  try {
    const list = await api('/api/rooms/active');
    $('#activeRooms').innerHTML = list.length ? `<div class="active-banner"><div class="panel"><b>Phòng đang mở:</b>${list.map(r => `<a class="btn sm green" href="/trinh-chieu?code=${r.code}" target="_blank">${icon('play')} ${esc(r.title)} – mã ${r.code} (${r.players} HS)</a>`).join('')}</div></div>` : '';
  } catch { /* ignore */ }
}

// ---------- đăng nhập / đăng ký ----------
function renderAuth(tab = 'login') {
  $('#topbar').classList.add('hidden'); $('#activeRooms').innerHTML = '';
  app.innerHTML = `<div class="auth-wrap">
    <div class="auth-hero"><div class="mn-logo"><span class="l1">MẬT NGỮ CẤM</span><span class="l2">HIỂU Ý ĐỒNG ĐỘI</span></div>
      <div class="heroes">${Object.keys(portraits).map(k => `${portraits[k]}`).join('')}</div>
      <p class="muted">Gameshow ôn tập 5–7 phút: học sinh được tự chia đội 4–6 bạn. Mỗi lượt một bạn làm người gợi ý – thấy từ khóa bí mật và các từ cấm, phải diễn đạt bằng cách khác; đồng đội suy luận đoán từ. Máy chủ kiểm tra từ cấm (cả khi viết không dấu) và chấm đáp án. Không loại ai, vai tự luân phiên, cuối mỗi lượt công bố từ khóa kèm giải thích.</p></div>
    <div class="panel fancy"><div class="tabs"><button data-t="login" class="${tab === 'login' ? 'on' : ''}">Đăng nhập</button><button data-t="reg" class="${tab === 'reg' ? 'on' : ''}">Đăng ký giáo viên</button></div>
      <form id="authForm" class="stack">
        ${tab === 'reg' ? '<div><label class="f">Họ và tên</label><input class="input" name="name" required maxlength="80"></div><div><label class="f">Trường (không bắt buộc)</label><input class="input" name="school" maxlength="120"></div>' : ''}
        <div><label class="f">Email</label><input class="input" name="email" type="email" required autocomplete="email" autocapitalize="off" spellcheck="false"></div>
        <div><label class="f">Mật khẩu</label><div class="pw-wrap"><input class="input" name="password" id="pwIn" type="password" required minlength="6" autocomplete="${tab === 'reg' ? 'new-password' : 'current-password'}" autocapitalize="off" autocorrect="off" spellcheck="false"><button type="button" class="pw-eye" id="pwEye" aria-label="Hiện mật khẩu">Hiện</button></div><small class="muted" id="pwWarn"></small></div>
        <button class="btn gold lg" style="width:100%">${tab === 'reg' ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
        <p class="muted small center">Học sinh không cần tài khoản – chỉ cần mã phòng. <a href="/play">Vào trang học sinh</a></p>
      </form></div></div>`;
  $$('.tabs button').forEach(b => b.onclick = () => renderAuth(b.dataset.t));
  $('#pwEye').onclick = () => { const i = $('#pwIn'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('#pwEye').textContent = show ? 'Ẩn' : 'Hiện'; };
  $('#pwIn').oninput = () => { $('#pwWarn').textContent = /[^\x20-\x7e]/.test($('#pwIn').value) ? 'Mật khẩu đang có chữ có dấu – kiểm tra bàn phím tiếng Việt (Telex/VNI) nếu không cố ý.' : ''; };
  $('#authForm').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { await api(tab === 'reg' ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: f }); me = await api('/api/auth/me'); toast(tab === 'reg' ? 'Chào mừng thầy cô! Hai bộ thẻ mẫu đã được tạo.' : 'Đăng nhập thành công', 'ok'); route(); }
    catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- danh sách bộ câu hỏi ----------
let filterState = { q: '', subject: '', grade: '', topic: '' };
async function renderSets() {
  const sets = await api('/api/sets');
  const uniq = (k) => [...new Set(sets.map(s => s[k]).filter(Boolean))].sort();
  app.innerHTML = `<div class="row between"><h1>Ngân hàng thẻ từ khóa</h1><div class="row"><a class="btn ghost" href="/api/import/template">${icon('download')} Tải tệp Excel mẫu</a><button class="btn gold" id="newSet">${icon('plus')} Tạo bộ thẻ</button></div></div>
    <div class="filters"><input class="input" id="fQ" placeholder="Tìm theo tên, chủ đề, bài học..." value="${esc(filterState.q)}" style="flex:1">
      ${['subject', 'grade', 'topic'].map(k => `<select class="input" data-f="${k}"><option value="">${{ subject: 'Tất cả môn học', grade: 'Tất cả khối lớp', topic: 'Tất cả chủ đề' }[k]}</option>${uniq(k).map(v => `<option ${filterState[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`).join('')}</div>
    <div class="sets-grid" id="setsGrid"></div>`;
  const draw = () => {
    const f = filterState; const q = f.q.toLowerCase();
    const list = sets.filter(s => (!f.subject || s.subject === f.subject) && (!f.grade || s.grade === f.grade) && (!f.topic || s.topic === f.topic) && (!q || [s.title, s.topic, s.lesson, s.subject, s.description].join(' ').toLowerCase().includes(q)));
    $('#setsGrid').innerHTML = list.map(s => `<div class="panel set-card"><h3>${esc(s.title)}</h3><div class="tags">${s.subject ? `<span class="badge">${esc(s.subject)}</span>` : ''}${s.grade ? `<span class="badge">${esc(s.grade)}</span>` : ''}${s.topic ? `<span class="badge">${esc(s.topic)}</span>` : ''}${s.lesson ? `<span class="badge">${esc(s.lesson)}</span>` : ''}</div>
      <div class="muted small">${s.count} thẻ / câu • cập nhật ${fmtTime(s.updated_at)}</div>
      <div class="acts"><button class="btn sm green" data-play="${s.id}" ${s.count ? '' : 'disabled'}>${icon('play')} Tạo phòng chơi</button><a class="btn sm" href="#bo/${s.id}">${icon('edit')} Soạn</a><button class="icon-btn" data-dup="${s.id}" title="Sao chép">${icon('dup')}</button><button class="icon-btn danger" data-del="${s.id}" title="Xóa">${icon('trash')}</button></div></div>`).join('') || '<div class="empty panel">Chưa có bộ thẻ nào phù hợp.</div>';
    $$('[data-play]').forEach(b => b.onclick = () => api(`/api/sets/${b.dataset.play}`).then(full => roomSetup(+b.dataset.play, { ...full, count: full.questions.length })).catch(e => toast(e.message, 'err')));
    $$('[data-dup]').forEach(b => b.onclick = async () => { await api(`/api/sets/${b.dataset.dup}/duplicate`, { method: 'POST' }); toast('Đã sao chép bộ thẻ', 'ok'); renderSets(); });
    $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa bộ thẻ này và toàn bộ thẻ bên trong? Lịch sử các buổi chơi vẫn được giữ.', 'Xóa')) { await api(`/api/sets/${b.dataset.del}`, { method: 'DELETE' }); toast('Đã xóa', 'ok'); renderSets(); } });
  };
  $('#fQ').oninput = (e) => { filterState.q = e.target.value; draw(); };
  $$('[data-f]').forEach(s => s.onchange = () => { filterState[s.dataset.f] = s.value; draw(); });
  $('#newSet').onclick = () => setMetaDialog(null);
  draw();
}
function setMetaDialog(set) {
  const s = set || {};
  const m = modal(`<header><h2>${set ? 'Thông tin bộ thẻ' : 'Tạo bộ thẻ mới'}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <form id="smf" class="stack"><div><label class="f">Tên bộ thẻ *</label><input class="input" name="title" required value="${esc(s.title || '')}"></div>
    <div class="grid2"><div><label class="f">Môn học</label><input class="input" name="subject" list="subjects" value="${esc(s.subject || '')}"></div><div><label class="f">Khối lớp</label><input class="input" name="grade" list="grades" value="${esc(s.grade || '')}"></div>
    <div><label class="f">Chủ đề</label><input class="input" name="topic" value="${esc(s.topic || '')}"></div><div><label class="f">Bài học</label><input class="input" name="lesson" value="${esc(s.lesson || '')}"></div></div>
    <div><label class="f">Mô tả</label><textarea class="input" name="description" rows="2">${esc(s.description || '')}</textarea></div>
    <div class="row" style="justify-content:flex-end"><button class="btn gold">Lưu</button></div></form>
    <datalist id="subjects">${['Toán', 'Ngữ văn', 'Tiếng Anh', 'Khoa học tự nhiên', 'Vật lí', 'Hóa học', 'Sinh học', 'Lịch sử', 'Địa lí', 'Tin học', 'Công nghệ', 'Giáo dục công dân', 'Tự nhiên và Xã hội', 'Tiếng Việt'].map(x => `<option>${x}</option>`).join('')}</datalist>
    <datalist id="grades">${[...Array(12)].map((_, i) => `<option>Lớp ${i + 1}</option>`).join('')}</datalist>`);
  $('#smf', m.el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    try { if (set) { await api(`/api/sets/${set.id}`, { method: 'PUT', body: f }); m.close(); renderSet(set.id); } else { const r = await api('/api/sets', { method: 'POST', body: f }); m.close(); location.hash = `bo/${r.id}`; } toast('Đã lưu', 'ok'); }
    catch (err) { toast(err.message, 'err'); }
  };
}

// ---------- soạn bộ câu hỏi ----------
async function renderSet(id) {
  let set;
  try { set = await api(`/api/sets/${id}`); } catch (e) { toast(e.message, 'err'); location.hash = 'bo-cau-hoi'; return; }
  const qs = set.questions; const cards = qs.filter(q => q.type === 'keyword'); const src = qs.length - cards.length;
  app.innerHTML = `<div class="row between"><div><a href="#bo-cau-hoi" class="muted">← Ngân hàng thẻ</a><h1 style="margin-top:4px">${esc(set.title)}</h1>
      <div class="row small">${[set.subject, set.grade, set.topic, set.lesson].filter(Boolean).map(x => `<span class="badge">${esc(x)}</span>`).join('')}<span class="muted">${cards.length} thẻ từ khóa${src ? ` • ${src} câu hỏi nguồn (chưa chuyển thành thẻ)` : ''}</span></div></div>
    <div class="row"><button class="btn ghost" id="editMeta">${icon('edit')} Thông tin</button><button class="btn green" id="playSet" ${cards.length ? '' : 'disabled'}>${icon('play')} Tạo phòng chơi</button></div></div>
    <div class="panel" style="margin:14px 0"><div class="row">
      <button class="btn gold" id="addQ">${icon('plus')} Thêm thẻ từ khóa</button>
      <button class="btn blue" id="impFile">${icon('upload')} Nhập Excel / CSV</button>
      <button class="btn blue" id="impWord">${icon('book')} Dán từ Word</button>
      <a class="btn ghost" href="/api/import/template">${icon('download')} Tệp Excel mẫu</a>
      <button class="btn purple" id="mkDrafts" ${src ? '' : 'disabled'} title="Chuyển câu trắc nghiệm / đúng sai / trả lời ngắn thành thẻ nháp để duyệt">${icon('wand')} Tạo thẻ từ câu hỏi</button>
      <button class="btn ghost" id="addSrc">Thêm câu hỏi nguồn</button>
      <button class="btn ghost" id="bulkSet">Đặt điểm hàng loạt</button>
      <button class="btn ghost" id="practice">${icon('link')} Link tự học</button>
      <button class="btn purple" id="chkSet">${icon('check')} Kiểm tra bộ thẻ</button>
    </div></div>
    <div id="qList">${qs.length ? '' : '<div class="empty panel">Bộ chưa có thẻ nào. Bấm “Thêm thẻ từ khóa” hoặc nhập từ Excel/Word.</div>'}</div>`;
  const list = $('#qList');
  list.innerHTML += qs.map((q, i) => `<div class="q-row ${q.type === 'keyword' ? '' : 'src'}" draggable="true" data-id="${q.id}"><span class="num" title="Kéo để đổi thứ tự">${i + 1}</span><div class="body"><div class="txt rich">${kwRow(q)}</div>
      <div class="row small" style="gap:6px;margin-top:4px"><span class="badge l${q.level}">${LEVEL_NAMES[q.level]}</span><span class="badge">${TYPE_NAMES[q.type] || q.type}</span>${q.type === 'keyword' ? `${q.data.mode ? `<span class="badge" style="background:${B.MODES[q.data.mode]?.color}">${B.MODES[q.data.mode]?.name}</span>` : ''}${q.data.media?.type === 'image' ? '<span class="badge">có hình ảnh</span>' : ''}${q.data.code ? '<span class="badge">có đoạn mã</span>' : ''}${q.data.explanation ? '' : '<span class="badge warn-b">thiếu giải thích</span>'}` : '<span class="badge">câu nguồn – chưa dùng khi chơi</span>'}<span class="muted">${q.points} điểm</span></div></div>
      <div class="acts"><button class="icon-btn" data-up="${i}" title="Lên">${icon('up')}</button><button class="icon-btn" data-dn="${i}" title="Xuống">${icon('down')}</button><button class="icon-btn" data-pv="${i}" title="Xem trước">${icon('eye')}</button><button class="icon-btn" data-ed="${i}" title="Sửa">${icon('edit')}</button><button class="icon-btn" data-cp="${q.id}" title="Sao chép">${icon('dup')}</button><button class="icon-btn danger" data-rm="${q.id}" title="Xóa">${icon('trash')}</button></div></div>`).join('');
  renderMath(list);
  const saveOrder = async (ids) => { await api(`/api/sets/${id}/order`, { method: 'PUT', body: { ids } }); renderSet(id); };
  const ids = qs.map(q => q.id);
  $$('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; saveOrder(ids); } });
  $$('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; if (i < ids.length - 1) { [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; saveOrder(ids); } });
  let dragId = null;
  $$('.q-row').forEach(r => {
    r.ondragstart = () => { dragId = +r.dataset.id; };
    r.ondragover = (e) => { e.preventDefault(); r.classList.add('drag-over'); };
    r.ondragleave = () => r.classList.remove('drag-over');
    r.ondrop = (e) => { e.preventDefault(); r.classList.remove('drag-over'); const to = ids.indexOf(+r.dataset.id); const from = ids.indexOf(dragId); if (from < 0 || from === to) return; ids.splice(from, 1); ids.splice(to, 0, dragId); saveOrder(ids); };
  });
  $$('[data-pv]').forEach(b => b.onclick = () => showPreview(qs[+b.dataset.pv]));
  $$('[data-ed]').forEach(b => b.onclick = () => openEditor({ question: qs[+b.dataset.ed], setId: id, onSaved: () => renderSet(id) }));
  $$('[data-cp]').forEach(b => b.onclick = async () => { await api(`/api/questions/${b.dataset.cp}/duplicate`, { method: 'POST' }); toast('Đã sao chép thẻ', 'ok'); renderSet(id); });
  $$('[data-rm]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa mục này?', 'Xóa')) { await api(`/api/questions/${b.dataset.rm}`, { method: 'DELETE' }); renderSet(id); } });
  $('#editMeta').onclick = () => setMetaDialog(set);
  $('#playSet').onclick = () => roomSetup(id, { ...set, count: qs.length, questions: qs });
  $('#addQ').onclick = () => openEditor({ setId: id, question: null, onSaved: () => renderSet(id) });
  $('#addSrc').onclick = () => {
    const m = modal(`<header><h2>Thêm câu hỏi nguồn</h2><button class="btn sm ghost" data-close>Đóng</button></header><p class="muted small">Câu hỏi nguồn không dùng trực tiếp khi chơi – sau khi soạn, bấm “Tạo thẻ từ câu hỏi” để chuyển thành thẻ từ khóa và duyệt.</p><div class="type-grid">${Object.entries(TYPE_NAMES).filter(([k]) => k !== 'keyword').map(([k, v]) => `<button data-t="${k}">${v}<small>${TYPE_DESC[k]}</small></button>`).join('')}</div>`, { wide: true });
    $$('[data-t]', m.el).forEach(b => b.onclick = () => { m.close(); openEditor({ setId: id, question: null, onSaved: () => renderSet(id) }); setTimeout(() => { const sel = $('#eType'); if (sel) { sel.value = b.dataset.t; sel.dispatchEvent(new Event('change')); } }, 30); });
  };
  $('#mkDrafts').onclick = async () => { try { const r = await api(`/api/sets/${id}/drafts`, { method: 'POST' }); if (!r.drafts.length) return toast('Không có câu hỏi nào chuyển được thành thẻ.', 'err'); draftReview(id, r.drafts, `Tạo thẻ từ ${r.drafts.length} câu hỏi${r.skipped ? ` (${r.skipped} câu không chuyển được)` : ''}`); } catch (e) { toast(e.message, 'err'); } };
  $('#chkSet').onclick = () => cardCheck(id);
  $('#impFile').onclick = () => importDialog(id, 'file');
  $('#impWord').onclick = () => importDialog(id, 'word');
  $('#bulkSet').onclick = () => {
    const m = modal(`<header><h2>Áp dụng cho tất cả câu hỏi</h2><button class="btn sm ghost" data-close>Đóng</button></header><div class="grid2"><div><label class="f">Thời gian (giây) – để trống nếu giữ nguyên</label><input class="input" id="bT" type="number" min="5"></div><div><label class="f">Điểm mỗi câu – để trống nếu giữ nguyên</label><input class="input" id="bP" type="number" min="0"></div></div><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn gold" id="bOk">Áp dụng</button></div>`);
    $('#bOk', m.el).onclick = async () => { await api(`/api/sets/${id}/bulk-update`, { method: 'POST', body: { time_limit: $('#bT', m.el).value, points: $('#bP', m.el).value } }); m.close(); toast('Đã cập nhật', 'ok'); renderSet(id); };
  };
  $('#practice').onclick = async () => {
    const enabled = !!set.practice_enabled;
    const m = modal(`<header><h2>Chế độ tự học</h2><button class="btn sm ghost" data-close>Đóng</button></header><p>Học sinh tự luyện một mình: MC đưa gợi ý tự động (gợi ý mẫu, giải thích đã che từ khóa, số tiếng và chữ cái đầu), học sinh đoán từ khóa và xem giải thích sau mỗi thẻ.</p>
      <label class="check"><input type="checkbox" id="pEn" ${enabled ? 'checked' : ''}> Bật link tự học cho bộ câu hỏi này</label><div id="pLink" style="margin-top:10px"></div><h3 style="margin-top:14px">Lượt tự học gần đây</h3><div id="pAtt" class="scroll" style="max-height:240px"></div>`);
    const show = async (en) => {
      const r = await api(`/api/sets/${id}/practice`, { method: 'POST', body: { enabled: en } }); set.practice_enabled = en ? 1 : 0;
      $('#pLink', m.el).innerHTML = en ? `<div class="row"><input class="input" readonly value="${esc(r.url)}" style="flex:1"><button class="btn sm gold" id="pCopy">Sao chép</button></div>` : '<p class="muted">Link đang tắt.</p>';
      const c = $('#pCopy', m.el); if (c) c.onclick = () => copyText(r.url).then(() => toast('Đã sao chép', 'ok'));
    };
    $('#pEn', m.el).onchange = (e) => show(e.target.checked);
    if (enabled) show(true);
    const att = await api(`/api/sets/${id}/practice-attempts`);
    $('#pAtt', m.el).innerHTML = att.length ? `<table class="tbl"><tr><th>Học sinh</th><th>Đúng</th><th>Điểm</th><th>Thời gian</th></tr>${att.map(a => `<tr><td>${esc(a.name)} ${a.student_code ? `<small class="muted">${esc(a.student_code)}</small>` : ''}</td><td>${a.correct}/${a.total}</td><td>${Math.round(a.knowledge)}</td><td>${fmtTime(a.created_at)}</td></tr>`).join('')}</table>` : '<p class="muted">Chưa có lượt tự học.</p>';
  };
}

function importDialog(setId, mode) {
  const m = modal(`<header><h2>${mode === 'file' ? 'Nhập thẻ từ khóa từ Excel / CSV' : 'Dán nội dung từ Word'}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    ${mode === 'file' ? `<p class="muted">Dùng <a href="/api/import/template">tệp Excel mẫu</a>: trang <b>Thẻ từ khóa</b> (Từ khóa, Từ cấm, Đáp án tương đương, Giải thích, Chế độ, Hình ảnh, Đoạn mã…) và trang <b>Câu hỏi cần chuyển</b> (câu trắc nghiệm/đúng sai/trả lời ngắn – hệ thống tạo thẻ nháp để thầy cô duyệt). Hỗ trợ .xlsx, .xls, .csv (UTF-8), .ods.</p><label class="btn blue">${icon('upload')} Chọn tệp<input type="file" id="impF" accept=".xlsx,.xls,.csv,.ods,.txt" hidden></label>`
      : `<p class="muted small">Mỗi thẻ bắt đầu bằng <b>Thẻ 1: Từ khóa</b>, các dòng sau: <b>Từ cấm:</b> a; b; c · <b>Tương đương:</b> … · <b>Giải thích:</b> … · <b>Chế độ:</b> Cấm từ / Ba từ / Ví dụ thực tế / Lập trình / Hình ảnh / Siêu tốc · <b>Hình ảnh:</b> đường dẫn · <b>Mã:</b> (các dòng mã ở dưới). Có thể dán cả câu hỏi <b>Câu 1:</b> … <b>Đáp án:</b> … – hệ thống tạo thẻ nháp để duyệt.</p>
      <textarea class="input" id="impT" rows="10" placeholder="Thẻ 1: Thuật toán\nTừ cấm: Bước; Giải quyết; Bài toán; Trình tự\nTương đương: Giải thuật\nGiải thích: Thuật toán là dãy hữu hạn các thao tác để giải một bài toán.\n\nCâu 2: Thủ đô của Việt Nam là?\nA. Huế\nB. Hà Nội\nĐáp án: B"></textarea><div class="row" style="justify-content:space-between;margin-top:8px"><label class="btn ghost">${icon('upload')} Hoặc chọn tệp Word (.docx)<input type="file" id="impF" accept=".docx,.txt" hidden></label><button class="btn blue" id="impParse">Phân tích</button></div>`}
    <div id="impRes" style="margin-top:12px"></div>`, { wide: true });
  const showRes = (r) => {
    const cards = r.questions.filter(q => q.type === 'keyword'); const drafts = r.drafts || [];
    $('#impRes', m.el).innerHTML = `${r.errors.length ? `<div class="panel" style="border-color:var(--red)"><b>Có ${r.errors.length} lỗi:</b><ul>${r.errors.slice(0, 30).map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      <h3>Xem trước: ${cards.length} thẻ hợp lệ${drafts.length ? ` · ${drafts.length} câu hỏi sẽ thành thẻ nháp cần duyệt` : ''}</h3><div class="scroll" style="max-height:300px">${cards.map((q, i) => `<div class="q-row"><span class="num">${i + 1}</span><div class="body"><div class="txt">${kwRow(q)}</div><div class="row small"><span class="badge l${q.level}">${LEVEL_NAMES[q.level]}</span>${q.data.mode ? `<span class="badge" style="background:${B.MODES[q.data.mode]?.color}">${B.MODES[q.data.mode]?.name}</span>` : ''}${q.data.explanation ? '' : '<span class="badge warn-b">thiếu giải thích</span>'}</div></div><button class="icon-btn" data-pvi="${i}">${icon('eye')}</button></div>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:10px;gap:8px">${drafts.length ? `<button class="btn purple" id="impDraft">Duyệt ${drafts.length} thẻ nháp…</button>` : ''}${cards.length ? `<button class="btn gold" id="impSave">Thêm ${cards.length} thẻ vào bộ</button>` : ''}</div>`;
    $$('[data-pvi]', m.el).forEach(b => b.onclick = () => showPreview(cards[+b.dataset.pvi]));
    const s = $('#impSave', m.el); if (s) s.onclick = async () => { try { const x = await api(`/api/sets/${setId}/questions/bulk`, { method: 'POST', body: { questions: cards } }); toast(`Đã thêm ${x.added} thẻ`, 'ok'); s.disabled = true; s.textContent = 'Đã thêm'; if (!drafts.length) { m.close(); renderSet(setId); } } catch (e) { toast(e.message, 'err'); } };
    const d = $('#impDraft', m.el); if (d) d.onclick = () => { m.close(); draftReview(setId, drafts, `Duyệt ${drafts.length} thẻ nháp từ tệp nhập`); };
  };
  $('#impF', m.el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); try { showRes(await api('/api/import/parse', { method: 'POST', body: fd })); } catch (err) { toast(err.message, 'err'); } };
  if (mode !== 'file') $('#impParse', m.el).onclick = async () => { try { showRes(await api('/api/import/parse', { method: 'POST', body: { text: $('#impT', m.el).value } })); } catch (err) { toast(err.message, 'err'); } };
}
// duyệt thẻ nháp tạo từ câu hỏi: giáo viên sửa từ khóa, từ cấm, giải thích rồi mới lưu (không tự động đưa vào trò chơi)
function draftReview(setId, drafts, title) {
  const m = modal(`<header><h2>${esc(title)}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <p class="muted small">Hệ thống đề xuất từ khóa (đáp án đúng) và từ cấm (các cụm quan trọng trong câu hỏi). Thầy cô kiểm tra, sửa và bỏ chọn thẻ chưa phù hợp. Câu đúng/sai cần tự nhập từ khóa.</p>
    <div class="row small" style="margin-bottom:8px"><label class="check"><input type="checkbox" id="drAll" checked> Chọn tất cả</label><span class="muted" id="drCount"></span></div>
    <div class="drafts scroll" style="max-height:60vh">${drafts.map((d, i) => `<div class="draft panel ${d.needsWord ? 'need' : ''}" data-i="${i}">
      <div class="row between"><label class="check"><input type="checkbox" data-use="${i}" ${d.needsWord ? '' : 'checked'}> <b>Thẻ ${i + 1}</b></label><span class="muted small">Từ câu: ${esc((d.source?.text || '').slice(0, 140))}</span></div>
      <div class="grid2"><div><label class="f">Từ khóa *</label><input class="input" data-w="${i}" value="${esc(d.data.word)}" placeholder="${d.needsWord ? 'Câu đúng/sai: hãy nhập từ khóa' : ''}"></div><div><label class="f">Từ cấm (cách nhau dấu ;)</label><input class="input" data-b="${i}" value="${esc(d.data.banned.join('; '))}"></div>
      <div><label class="f">Đáp án tương đương (dấu ;)</label><input class="input" data-a="${i}" value="${esc((d.data.alts || []).join('; '))}"></div><div><label class="f">Giải thích</label><input class="input" data-e="${i}" value="${esc(d.data.explanation || '')}"></div></div>
      <div class="dr-warn small" data-wr="${i}"></div></div>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn gold" id="drSave">Lưu các thẻ đã chọn</button></div>`, { wide: true });
  const split = (v) => v.split(/[;\n|]/).map(x => x.trim()).filter(Boolean);
  const read = (i) => { const d = drafts[i]; return { ...d, data: { ...d.data, word: $(`[data-w="${i}"]`, m.el).value.trim(), banned: split($(`[data-b="${i}"]`, m.el).value).slice(0, 8), alts: split($(`[data-a="${i}"]`, m.el).value), explanation: $(`[data-e="${i}"]`, m.el).value.trim() } }; };
  const check = () => {
    let n = 0;
    drafts.forEach((_, i) => { const x = read(i).data; const use = $(`[data-use="${i}"]`, m.el).checked; if (use) n++; const w = [];
      if (!x.word) w.push('Chưa có từ khóa'); else x.banned.forEach(b => { if (B.findBanned(b, B.bannedList({ word: x.word, alts: [], banned: [] })).length) w.push(`“${b}” trùng từ khóa`); });
      if (x.word && x.banned.length < 2) w.push('Nên có 2–4 từ cấm');
      $(`[data-wr="${i}"]`, m.el).innerHTML = w.map(t => `<span class="warn">${esc(t)}</span>`).join(' · '); });
    $('#drCount', m.el).textContent = `${n}/${drafts.length} thẻ được chọn`;
  };
  m.el.addEventListener('input', check); m.el.addEventListener('change', check);
  $('#drAll', m.el).onchange = (e) => { $$('[data-use]', m.el).forEach(c => { c.checked = e.target.checked; }); check(); };
  check();
  $('#drSave', m.el).onclick = async () => {
    const pick = drafts.map((_, i) => i).filter(i => $(`[data-use="${i}"]`, m.el).checked).map(read);
    if (!pick.length) return toast('Chưa chọn thẻ nào', 'err');
    const miss = pick.findIndex(x => !x.data.word); if (miss >= 0) return toast('Có thẻ được chọn nhưng chưa có từ khóa', 'err');
    try { const x = await api(`/api/sets/${setId}/questions/bulk`, { method: 'POST', body: { questions: pick.map(d => ({ type: 'keyword', level: d.level, points: d.points, time_limit: 60, data: d.data })) } }); toast(`Đã lưu ${x.added} thẻ từ khóa`, 'ok'); m.close(); renderSet(setId); }
    catch (e) { toast(e.message, 'err'); }
  };
}

// ---------- tạo phòng ----------
// kiểm tra bộ thẻ trước khi mở phòng: thẻ dùng được, độ phủ 6 chế độ, câu chưa chuyển, kế hoạch các lượt
async function cardCheck(setId, { silent, rounds = 5, modes, events = true } = {}) {
  let r; try { r = await api(`/api/sets/${setId}/card-check?rounds=${rounds}&events=${events ? 1 : 0}${modes ? `&modes=${modes.join(',')}` : ''}`); } catch (e) { toast(e.message, 'err'); return null; }
  if (silent) return r;
  const M = meta.modes || B.MODES;
  const m = modal(`<header><h2>Kiểm tra bộ thẻ</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <div class="tiles"><div class="panel tile"><b>${r.usable}</b>thẻ dùng được</div><div class="panel tile"><b>${r.total}</b>mục trong bộ</div><div class="panel tile"><b>${Object.values(r.modes).filter(Boolean).length}/6</b>chế độ có thẻ</div><div class="panel tile"><b>${r.skipped.length}</b>câu chưa chuyển</div></div>
    <div class="mode-cov">${Object.entries(M).map(([k, v]) => `<div class="${r.modes[k] ? 'on' : ''}" style="--mc:${v.color}"><b>${esc(v.name)}</b><span>${r.modes[k] ? `${r.modes[k]} thẻ` : 'chưa có thẻ phù hợp'}</span><small>${esc(v.giver)}</small></div>`).join('')}</div>
    ${!r.usable ? `<div class="panel warn-box"><b>Cần ít nhất 1 thẻ từ khóa để tạo phòng.</b></div>` : r.usable < 5 ? `<div class="panel warn-box">Bộ mới có ${r.usable} thẻ – mỗi đội nhận một thẻ khác nhau mỗi lượt, nên có ít nhất (số đội × số lượt) thẻ để hạn chế lặp lại.</div>` : `<div class="panel ok-box">${icon('check')} Bộ thẻ sẵn sàng.</div>`}
    <h3>Dự kiến các lượt</h3><ol>${r.plan.map(x => `<li><span class="badge" style="background:${M[x.mode]?.color}">${esc(M[x.mode]?.name || x.mode)}</span>${x.event ? ` <span class="badge gold">${x.event.split('+').map(e => esc(B.EVENTS[e]?.name || e)).join(' + ')}</span>` : ''}</li>`).join('')}</ol>
    ${r.skipped.length ? `<h3>Mục chưa dùng được (${r.skipped.length})</h3><ul>${r.skipped.slice(0, 40).map(x => `<li>Mục <b>${x.index}</b> (${esc(TYPE_NAMES[x.type] || x.type)}): ${esc(x.reason)}</li>`).join('')}</ul>` : ''}`, { wide: true });
  renderMath(m.el); return r;
}
function roomSetup(setId, set) {
  const d = meta.defaults; const T = meta.timing || B.DEFAULTS; const M = meta.modes || B.MODES;
  const sw = (k, label, desc = '') => `<div class="opt-line"><div><b>${label}</b>${desc ? `<div class="muted small">${desc}</div>` : ''}</div><label class="switch"><input type="checkbox" data-s="${k}" ${d[k] ? 'checked' : ''}><span></span></label></div>`;
  const num = (k, label, desc, min, max, step = 1) => `<div class="opt-line"><div><b>${label}</b><div class="muted small">${desc}</div></div><input class="input" type="number" data-n="${k}" value="${d[k]}" min="${min}" max="${max}" step="${step}" style="width:100px"></div>`;
  let m = null; let chk = null;
  m = modal(`<header><h2>Tạo phòng: ${esc(set?.title || '')}</h2><button class="btn sm ghost" data-close>Đóng</button></header>
    <div class="room-setup">
      <div class="panel" id="chkBox"><span class="muted">Đang kiểm tra bộ thẻ…</span></div>
      <div class="muted small">Chương trình: vào phòng (${T.joinSec}s) → giới thiệu (${T.introSec}s) → mỗi lượt: gợi ý → suy luận → công bố từ khóa + giải thích (${T.feedbackSec}s) → tổng kết kiến thức (${T.summarySec}s) → danh hiệu (${T.resultsSec}s). Các đội chơi cùng lúc, mỗi đội một thẻ khác nhau; vai người gợi ý tự luân phiên; không loại ai.</div>
      <label class="f">Thời lượng buổi chơi</label><div class="mode-cards four" id="minPick">
        ${[5, 6, 7].map(n => `<label><input type="radio" name="minutes" value="${n}" ${d.minutes === n ? 'checked' : ''}><b>${n} phút</b><span class="muted small">Gợi ý ${B.suggestRounds(n, d.clueSec, d.guessSec)} lượt</span></label>`).join('')}
        <label><input type="radio" name="minutes" value="custom"><b>Tùy chỉnh</b><span class="muted small"><input class="input" type="number" id="minCustom" min="3" max="30" value="10" style="width:80px"> phút</span></label></div>
      ${num('rounds', 'Số lượt', `Mặc định ${T.rounds} lượt (tối đa ${B.MAX_ROUNDS}); mỗi bạn lần lượt làm người gợi ý`, 1, B.MAX_ROUNDS)}
      ${num('teamSize', 'Số thành viên mỗi đội', `${B.MIN_TEAM}–${B.MAX_TEAM} bạn; hệ thống tự chia đều khi bắt đầu`, B.MIN_TEAM, B.MAX_TEAM)}
      ${num('teamCount', 'Số đội (0 = tự động)', 'Đặt số đội cố định nếu muốn, ví dụ 8 đội cho lớp 45 bạn', 0, 15)}
      ${num('clueSec', 'Thời gian gợi ý (giây)', `Mặc định ${T.clueSec} giây; người gợi ý vẫn có thể gửi thêm gợi ý khi đồng đội đang đoán`, 8, 120)}
      ${num('guessSec', 'Thời gian suy luận (giây)', `Mặc định ${T.guessSec} giây (lượt Siêu tốc luôn là ${T.rushGuessSec} giây)`, 10, 180, 5)}
      <label class="f">Chế độ chơi được dùng</label><div class="mode-pick" id="modePick">${B.MODE_KEYS.map(k => `<label style="--mc:${M[k].color}"><input type="checkbox" data-mode="${k}" ${(d.modes || []).includes(k) ? 'checked' : ''}><b>${esc(M[k].name)}</b><small>${esc(M[k].giver)}</small><i data-mc="${k}"></i></label>`).join('')}</div>
      <div class="panel warn-box" id="estBox"></div>
      <div class="opt-line"><div><b>Tên lớp trên màn trình chiếu</b><div class="muted small">Ví dụ 7A. Để trống nếu không muốn hiện.</div></div><input class="input" data-t="className" maxlength="20" placeholder="7A" style="width:120px"></div>
      ${sw('events', 'Tình huống bất ngờ', 'Lượt thử thách Ba từ bất ngờ và đổi vai bất ngờ (không bao giờ làm mất điểm đã có)')}
      ${sw('voice', 'Giọng đọc của MC robot', 'Đọc lời dẫn bằng giọng tiếng Việt có sẵn trên máy trình chiếu')}
      ${sw('speedBonus', 'Điểm thưởng tốc độ', 'Tối đa +20% điểm khi đoán đúng nhanh')}
      ${sw('showLeaderboard', 'Hiển thị bảng xếp hạng', 'Chỉ nêu nhóm dẫn đầu, không bao giờ nêu tên học sinh điểm thấp')}
      ${sw('requireStudentCode', 'Bắt buộc nhập mã học sinh')}
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn gold lg" id="mkRoom">${icon('play')} Tạo phòng & mở màn hình trình chiếu</button></div></div>`, { wide: true });
  const minutes = () => { const v = $$('[name=minutes]', m.el).find(r => r.checked)?.value; return v === 'custom' ? +$('#minCustom', m.el).value || 6 : +v; };
  const val = (k) => { const v = +$(`[data-n=${k}]`, m.el).value; return Number.isFinite(v) ? v : d[k]; };
  const modes = () => $$('[data-mode]', m.el).filter(c => c.checked).map(c => c.dataset.mode);
  const est = () => {
    const n = val('rounds') || 1, c = val('clueSec') || T.clueSec, g = val('guessSec') || T.guessSec; const sec = B.estimateSec(n, c, g); const min = minutes();
    const warn = [];
    if (sec > min * 60 + 40) warn.push(`Với ${n} lượt × ${B.roundSec(c, g)} giây, buổi chơi dài khoảng ${Math.round(sec / 60 * 10) / 10} phút, vượt ${min} phút. Nên dùng ${B.suggestRounds(min, c, g)} lượt.`);
    if (!modes().length) warn.push('Chưa chọn chế độ nào – sẽ dùng chế độ Cấm từ.');
    if (chk) { modes().forEach(k => { if (!chk.modes[k]) warn.push(`Chế độ “${M[k].name}” chưa có thẻ phù hợp – lượt đó sẽ dùng chế độ Cấm từ.`); }); }
    $('#estBox', m.el).innerHTML = `<b>Dự kiến: khoảng ${Math.round(sec / 60 * 10) / 10} phút</b> (vào phòng ${T.joinSec}s, giới thiệu ${T.introSec}s, ${n} lượt × (gợi ý ${c}s + suy luận ${g}s + công bố ${T.feedbackSec}s), tổng kết ${T.summarySec}s, kết quả ${T.resultsSec}s)${warn.map(x => `<div class="warn">${esc(x)}</div>`).join('')}`;
  };
  const sug = () => { $('[data-n=rounds]', m.el).value = B.suggestRounds(minutes(), val('clueSec'), val('guessSec')); est(); };
  $$('[name=minutes]', m.el).forEach(r => r.onchange = sug);
  $('#minCustom', m.el).oninput = () => { $$('[name=minutes]', m.el).find(r => r.value === 'custom').checked = true; sug(); };
  $$('[data-n]', m.el).forEach(i => i.addEventListener('input', est));
  $$('[data-mode]', m.el).forEach(i => i.addEventListener('change', est));
  $('[data-t=className]', m.el).value = localStorage.getItem('mn_class') || '';
  est();
  cardCheck(setId, { silent: true, rounds: val('rounds') }).then(r => {
    chk = r; if (!r) return;
    $('#chkBox', m.el).innerHTML = `<b>${r.usable}</b> thẻ dùng được (trong ${r.total} mục) · ${Object.values(r.modes).filter(Boolean).length}/6 chế độ có thẻ${r.skipped.length ? ` · ${r.skipped.length} câu chưa chuyển thành thẻ` : ''} <button class="btn sm ghost" id="chkMore">Xem chi tiết</button>`;
    $('#chkMore', m.el).onclick = () => cardCheck(setId, { rounds: val('rounds'), modes: modes() });
    $$('[data-mc]', m.el).forEach(i => { i.textContent = `${r.modes[i.dataset.mc] || 0} thẻ`; });
    if (!r.usable) { $('#mkRoom', m.el).disabled = true; $('#mkRoom', m.el).title = 'Cần ít nhất 1 thẻ từ khóa'; }
    est();
  });
  $('#mkRoom', m.el).onclick = async () => {
    const settings = { minutes: minutes(), modes: modes() };
    $$('[data-s]', m.el).forEach(c => { settings[c.dataset.s] = c.checked; });
    $$('[data-n]', m.el).forEach(c => { settings[c.dataset.n] = +c.value; });
    $$('[data-t]', m.el).forEach(c => { settings[c.dataset.t] = c.value.trim(); }); localStorage.setItem('mn_class', settings.className || '');
    const w = window.open('about:blank', '_blank');
    try { const r = await api('/api/rooms', { method: 'POST', body: { setId, settings } }); m.close(); const url = `/trinh-chieu?code=${r.code}`; if (w) w.location = url; else location.href = url; toast(`Đã tạo phòng ${r.code}`, 'ok'); loadActive(); }
    catch (e) { w?.close(); toast(e.message, 'err'); }
  };
}

// ---------- lịch sử ----------
async function renderHistory() {
  const list = await api('/api/sessions');
  app.innerHTML = `<h1>Lịch sử các buổi tổ chức</h1><div class="panel scroll"><table class="tbl"><tr><th>Thời gian</th><th>Bộ câu hỏi</th><th>Mã phòng</th><th>Học sinh</th><th>Trạng thái</th><th></th></tr>
    ${list.map(s => `<tr><td>${fmtTime(s.created_at)}</td><td>${esc(s.set_title)}</td><td>${s.code}</td><td>${s.players}</td><td>${s.live ? '<span class="badge l1">Đang mở</span>' : s.status === 'ended' ? '<span class="badge">Đã kết thúc</span>' : '<span class="badge">Chưa hoàn tất</span>'}</td>
      <td class="row" style="gap:4px;flex-wrap:nowrap">${s.live ? `<a class="btn sm green" href="/trinh-chieu?code=${s.code}" target="_blank">Trình chiếu</a>` : ''}<a class="btn sm" href="#bao-cao/${s.id}">${icon('report')} Báo cáo</a><button class="icon-btn danger" data-del="${s.id}">${icon('trash')}</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Chưa có buổi chơi nào.</td></tr>'}</table></div>`;
  $$('[data-del]').forEach(b => b.onclick = async () => { if (await confirmBox('Xóa vĩnh viễn buổi chơi và kết quả?', 'Xóa')) { await api(`/api/sessions/${b.dataset.del}`, { method: 'DELETE' }); renderHistory(); } });
}

// ---------- báo cáo ----------
async function renderReport(id) {
  let r; try { r = await api(`/api/sessions/${id}/report`); } catch (e) { toast(e.message, 'err'); return; }
  const s = r.summary, g = r.game;
  const bins = Array(10).fill(0); r.students.filter(p => p.guessTurns).forEach(p => { bins[Math.min(9, Math.floor(p.guessRate / 10))]++; }); const bmax = Math.max(1, ...bins);
  const bar = (v) => `<div class="hbar" style="margin:0"><span class="b" style="width:70px"><i style="width:${v}%;background:${v >= 70 ? '#3ddc84' : v >= 40 ? '#ffd36b' : '#ff6b7a'}"></i></span>${v}%</div>`;
  app.innerHTML = `<div class="row between"><div><a href="#lich-su" class="muted">← Lịch sử</a><h1 style="margin-top:4px">Báo cáo: ${esc(r.session.title)}</h1><div class="muted">${fmtTime(r.session.started_at || r.session.created_at)} • mã ${r.session.code}${g.settings.className ? ` • lớp ${esc(g.settings.className)}` : ''} • ${g.settings.modes.map(esc).join(', ')}</div></div>
    <div class="row"><a class="btn sm green" href="/api/sessions/${id}/export.xlsx">${icon('download')} Excel</a><a class="btn sm blue" href="/api/sessions/${id}/export.csv">${icon('download')} CSV</a><a class="btn sm red" href="/api/sessions/${id}/export.pdf">${icon('download')} PDF</a></div></div>
    <div class="tiles"><div class="panel tile"><b>${s.players}</b>học sinh</div><div class="panel tile"><b>${s.teams}</b>đội</div><div class="panel tile"><b>${s.rounds}</b>lượt</div><div class="panel tile"><b>${s.rate}%</b>lượt đoán đúng (${s.correct}/${s.chances})</div><div class="panel tile"><b>${s.avgKnowledge} / ${s.avgExpress}</b>TB điểm kiến thức / diễn đạt</div><div class="panel tile"><b>${s.fouls}</b>lần chạm từ cấm</div><div class="panel tile"><b>${esc(g.classTitle || '-')}</b>danh hiệu tập thể</div></div>
    ${g.titles.length ? `<div class="panel" style="margin-top:14px"><h3>Danh hiệu</h3><div class="row">${g.titles.map(t => `<span class="badge gold">${esc(t.name)}: <b>${esc(t.player || (t.team ? 'Đội ' + t.team : ''))}</b></span>`).join('')}</div></div>` : ''}
    <div class="grid2"><div class="panel"><h3>Phân bố tỉ lệ đoán đúng của học sinh</h3><div class="chart-bars">${bins.map((v, i) => `<div class="c"><b>${v || ''}</b><i style="height:${v / bmax * 140}px"></i><span>${i * 10}-${i * 10 + 10}%</span></div>`).join('')}</div></div>
      <div class="panel"><h3>Từ khóa lớp chưa đoán được – cần ôn lại</h3>${r.missed.length ? r.missed.map(c => `<div class="conf-row"><div class="small"><b>${esc(c.word)}</b> · ${c.correct}/${c.total} lượt đoán đúng (${c.rate}%)${c.fouls ? ` · ${c.fouls} lần chạm từ cấm` : ''}</div>${c.explanation ? `<div class="small muted">${esc(c.explanation.slice(0, 220))}</div>` : ''}</div>`).join('') : '<p class="muted">Lớp đoán được hầu hết các từ khóa.</p>'}</div></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Kết quả từng học sinh <small class="muted">(đánh giá riêng kiến thức và khả năng diễn đạt)</small></h3><table class="tbl"><tr><th>#</th><th>Họ tên</th><th>Mã HS</th><th>Đội</th><th>Điểm KT</th><th>Điểm DĐ</th><th>Tổng</th><th>Đoán đúng</th><th>Tỉ lệ</th><th>Lượt gợi ý</th><th>Giúp đồng đội</th><th>Chạm từ cấm</th><th>Danh hiệu</th></tr>
      ${r.students.map(p => `<tr><td>${p.rank}</td><td>${esc(p.name)}</td><td>${esc(p.studentCode)}</td><td>${esc(p.team)}</td><td><b>${p.knowledge}</b></td><td><b>${p.express}</b></td><td>${p.total}</td><td>${p.correct}/${p.guessTurns}</td><td>${bar(p.guessRate)}</td><td>${p.giverTurns}</td><td>${p.helped}/${p.helpedOf}${p.helpedOf ? ` (${p.helpRate}%)` : ''}</td><td>${p.fouls}</td><td class="small">${p.titles.map(t => `<span class="badge gold">${esc(t)}</span>`).join(' ')}</td></tr>`).join('') || '<tr><td colspan="13" class="muted">Chưa có học sinh.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Các đội</h3><table class="tbl"><tr><th>Đội</th><th>Thành viên</th><th>Điểm</th><th>Đoán đúng</th><th>Tỉ lệ</th></tr>${r.teams.map(t => `<tr><td><span class="badge" style="background:${t.color}">${esc(t.name)}</span></td><td class="small">${(t.members || []).map(esc).join(', ')}</td><td>${t.score}</td><td>${t.correct}/${t.chances}</td><td>${bar(t.rate)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Chưa chia đội.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Thống kê theo thẻ từ khóa</h3><table class="tbl"><tr><th>Thẻ</th><th>Từ khóa</th><th>Từ cấm</th><th>Chế độ</th><th>Đội</th><th>Đoán đúng</th><th>Tỉ lệ</th><th>Chạm từ cấm</th></tr>
      ${r.cards.map(c => `<tr><td>${c.number}</td><td><b>${esc(c.word)}</b>${c.alts ? `<div class="small muted">= ${esc(c.alts)}</div>` : ''}</td><td class="small">${esc(c.banned)}</td><td class="small">${esc(c.modes)}</td><td class="small">${esc(c.teams)}</td><td>${c.correct}/${c.total}</td><td>${bar(c.rate)}</td><td>${c.fouls}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Chưa có lượt nào.</td></tr>'}</table></div>
    <div class="panel scroll" style="margin-top:14px"><h3>Các lượt chơi và lời gợi ý</h3><table class="tbl"><tr><th>Lượt</th><th>Chế độ</th><th>Đội</th><th>Từ khóa</th><th>Người gợi ý</th><th>Lời gợi ý</th><th>Chạm từ cấm</th><th>Đoán đúng</th></tr>
      ${r.turns.map(t => `<tr><td>${t.round}</td><td class="small">${esc(t.mode)}${t.event ? `<div class="muted">${esc(t.event)}</div>` : ''}</td><td>${esc(t.team)}</td><td><b>${esc(t.word)}</b></td><td>${esc(t.giver)}</td><td class="small">${esc(t.clues)}</td><td>${t.fouls}</td><td>${t.correct}/${t.total}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Chưa có lượt nào.</td></tr>'}</table></div>`;
  renderMath(app);
}

// ---------- tài khoản ----------
function renderAccount() {
  app.innerHTML = `<h1>Tài khoản giáo viên</h1><div class="grid2"><form class="panel stack" id="pf"><h3>Thông tin</h3><div><label class="f">Email</label><input class="input" value="${esc(me.email)}" disabled></div><div><label class="f">Họ tên</label><input class="input" name="name" value="${esc(me.name)}"></div><div><label class="f">Trường</label><input class="input" name="school" value="${esc(me.school || '')}"></div><button class="btn gold">Lưu thông tin</button></form>
    <form class="panel stack" id="pw"><h3>Đổi mật khẩu</h3><div><label class="f">Mật khẩu hiện tại</label><input class="input" type="password" name="password" required></div><div><label class="f">Mật khẩu mới</label><input class="input" type="password" name="newPassword" minlength="6" required></div><button class="btn blue">Đổi mật khẩu</button></form></div>
    <div class="panel" style="margin-top:14px"><h3>Bảo vệ thông tin học sinh</h3><p class="muted">Học sinh không cần tài khoản. Hệ thống chỉ lưu họ tên, mã học sinh (nếu có) và kết quả trả lời; chỉ giáo viên tạo phòng mới xem được báo cáo. Thầy cô có thể xóa vĩnh viễn một buổi chơi trong mục Lịch sử.</p></div>`;
  $('#pf').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('/api/auth/me', { method: 'PUT', body: f }); me = await api('/api/auth/me'); toast('Đã lưu', 'ok'); route(); } catch (err) { toast(err.message, 'err'); } };
  $('#pw').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('/api/auth/me', { method: 'PUT', body: f }); toast('Đã đổi mật khẩu', 'ok'); e.target.reset(); } catch (err) { toast(err.message, 'err'); } };
}

boot();

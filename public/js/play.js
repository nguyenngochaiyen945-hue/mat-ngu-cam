// Thiết bị học sinh – Mật Ngữ Cấm: vào phòng không cần tài khoản, chọn nhân vật, được tự động chia đội và luân phiên vai.
// Người gợi ý thấy thẻ từ khóa + danh sách từ cấm và gõ lời gợi ý (máy chủ kiểm tra từ cấm, cả khi viết không dấu);
// người đoán KHÔNG bao giờ nhận từ khóa, chỉ thấy lời gợi ý và đoán tối đa 3 lần (máy chủ chấm).
// Cuối lượt: công bố từ khóa và giải thích. Không loại ai, không trừ điểm đã có. Tự kết nối lại khi rớt mạng.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as T from './shared/taboo.mjs';
import { $, $$, esc, api, toast, renderMath, icon, rich, mediaHtml } from './common.js';
import { sfx, cue, playMusic, ensureAudio, audioSettings, setMuted, setVolume, setCalm } from './audio.js';
import { avatarSvg, COLORS } from './art.js';
import { StageView, drawIcon } from './stage.js';

const qs = new URLSearchParams(location.search);
let code = qs.get('code') || ''; const practice = qs.get('tuhoc') || qs.get('practice') || '';
let sock = null, myKey = null, me = null, ph = null, offset = 0, finalData = null, fb = null, stage = null;
let tv = null, tvSig = '', draft = '', guessDraft = '', sending = false, lastTick = -1;
const keyFor = (c) => `mn_key_${c}`;
const serverNow = () => Date.now() + offset;
const CHEER = ['Hiểu ý quá!', 'Thần giao cách cảm!', 'Đồng đội tuyệt vời!', 'Chuẩn không cần chỉnh!'];

const soundIcon = () => { $('#btnSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIcon();
$('#btnSettings').innerHTML = icon('settings');
$('#btnSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIcon(); };
$('#btnSettings').onclick = openSettings;
$('#sheetX').onclick = () => $('#sheet').classList.add('hidden');

// ================= Tham gia =================
$('#inCode').value = code;
$('#btnCode').onclick = checkCode;
$('#inCode').addEventListener('keydown', e => { if (e.key === 'Enter') checkCode(); });
let roomInfo = null; let look = JSON.parse(localStorage.getItem('mn_look') || 'null') || { avatar: T.AVATAR_KEYS[Math.floor(Math.random() * T.AVATAR_KEYS.length)], color: Math.floor(Math.random() * COLORS.length) };
if (!T.AVATARS[look.avatar]) look.avatar = T.AVATAR_KEYS[0];
async function checkCode() {
  ensureAudio();
  code = $('#inCode').value.replace(/\D/g, '');
  if (code.length !== 6) return toast('Mã phòng gồm 6 chữ số', 'err');
  const r = await api(`/api/public/room/${code}`).catch(() => ({}));
  if (!r.exists) return toast('Không tìm thấy phòng. Kiểm tra lại mã nhé.', 'err');
  history.replaceState(null, '', `/play?code=${code}`);
  if (localStorage.getItem(keyFor(code))) return connect({ key: localStorage.getItem(keyFor(code)) });
  if (r.locked) return toast('Phòng đã khóa. Nhờ thầy cô mở khóa nhé.', 'err');
  roomInfo = r; showProfile();
}
function showProfile() {
  $('#stepCode').classList.add('hidden'); $('#stepHero').classList.remove('hidden');
  $('#roomTitle').textContent = roomInfo?.title || '';
  if (roomInfo?.requireStudentCode) { $('#codeLbl').textContent = 'Mã học sinh (bắt buộc)'; $('#inSid').placeholder = 'Nhập mã học sinh'; }
  $('#inName').value = $('#inName').value || localStorage.getItem('mn_name') || '';
  renderLook();
}
function renderLook() {
  $('#avGrid').innerHTML = T.AVATAR_KEYS.map(k => `<button type="button" class="av ${look.avatar === k ? 'on' : ''}" data-a="${k}">${avatarSvg(k, 58, COLORS[look.color])}<span>${esc(T.AVATARS[k].name)}</span></button>`).join('');
  $('#colGrid').innerHTML = COLORS.map((c, i) => `<button type="button" class="${look.color === i ? 'on' : ''}" data-c="${i}" style="background:${c}" aria-label="Màu ${i + 1}"></button>`).join('');
  $$('#avGrid .av').forEach(b => b.onclick = () => { look.avatar = b.dataset.a; sfx.select(); renderLook(); });
  $$('#colGrid button').forEach(b => b.onclick = () => { look.color = +b.dataset.c; sfx.select(); renderLook(); });
}
if (practice) api(`/api/practice/${encodeURIComponent(practice)}`).then(p => { roomInfo = { title: `Tự luyện: ${p.title}` }; showProfile(); }).catch(e => toast(e.message, 'err'));
else if (code.length === 6) checkCode();
$('#btnJoin').onclick = () => {
  ensureAudio();
  const name = $('#inName').value.trim(); if (!name) return toast('Em hãy nhập tên hoặc biệt danh nhé', 'err');
  if (roomInfo?.requireStudentCode && !$('#inSid').value.trim()) return toast('Em hãy nhập mã học sinh', 'err');
  localStorage.setItem('mn_name', name); localStorage.setItem('mn_look', JSON.stringify(look));
  if (practice) return connect({ solo: true, name, look, studentCode: $('#inSid').value.trim() });
  connect({ name, studentCode: $('#inSid').value.trim(), look });
};

function connect(data) {
  if (sock) sock.disconnect();
  sock = io({ transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 3000 });
  let first = true;
  sock.on('connect', () => {
    if (data.solo) {
      if (!first) { showOverlay(`<div class="panel holo center"><h2>Mất kết nối</h2><p>Buổi tự luyện đã dừng. Em hãy bắt đầu lại nhé.</p><button class="btn neon" onclick="location.reload()">Chơi lại</button></div>`); return; }
      sock.emit('solo:join', { practiceCode: practice, name: data.name, look: data.look, studentCode: data.studentCode }, (r) => { if (r.error) { toast(r.error, 'err'); return; } myKey = r.key; enterGame(); setTimeout(() => sock.emit('solo:start', null, () => {}), 600); });
      first = false; return;
    }
    const payload = first ? { code, ...data } : { code, key: myKey };
    sock.emit('player:join', payload, (r) => {
      if (r.error) { if (data.key && first) { localStorage.removeItem(keyFor(code)); location.reload(); return; } toast(r.error, 'err'); return; }
      myKey = r.key; localStorage.setItem(keyFor(code), r.key); if (first) enterGame(); else toast('Đã kết nối lại – điểm và vai của em vẫn còn nguyên', 'ok');
      first = false;
    });
  });
  sock.on('disconnect', () => { if (ph?.phase !== 'ended') toast('Mất kết nối… đang thử kết nối lại', 'err'); });
  sock.on('kicked', (d) => { localStorage.removeItem(keyFor(code)); showOverlay(`<div class="panel holo center"><h2>Đã rời phòng</h2><p>${esc(d.reason)}</p><button class="btn neon" onclick="location.href='/play'">Tham gia lại</button></div>`); sock.disconnect(); });
  sock.on('phase', onPhase);
  sock.on('self', onSelf);
  sock.on('feedback', (d) => { fb = d; if (ph?.phase === 'feedback') showFeedback(); });
  sock.on('teamFx', onTeamFx);
  sock.on('notice', (n) => { toast(n.text, 'err'); sfx.encourage?.(); });
  sock.on('final', (d) => { finalData = d; if (ph && ['results', 'ended'].includes(ph.phase)) showFinal(); });
}
function enterGame() {
  $('#joinView').classList.add('hidden'); $('#gameView').classList.remove('hidden'); playMusic('show');
  if (!stage) { stage = new StageView($('#mcCanvas'), { mode: 'phone', home: 'phone' }); }
}

// ================= Dữ liệu cá nhân & lượt chơi =================
function onSelf(s) {
  if (s.serverNow) offset = s.serverNow - Date.now();
  const first = !me; me = s; renderStats(); renderTeamTag();
  if (first && ph?.phase === 'lobby') showOverlay(lobbyHtml(), 'lobby');
  const prev = tv; tv = s.tv;
  if (ph && ['clue', 'guess'].includes(ph.phase)) {
    const sig = tv ? [tv.round, tv.role, tv.phase, tv.mode, tv.giver?.id].join('|') : 'none';
    if (sig !== tvSig) { tvSig = sig; if (tv && (!prev || prev.round !== tv.round || prev.role !== tv.role)) { draft = ''; guessDraft = ''; onNewRole(); } renderTurn(); }
    else updateTurn();
  }
}
function renderStats() {
  if (!me) return;
  $('#hStats').innerHTML = `<span class="chip-s" title="Điểm kiến thức (đoán đúng)">${icon('star')}<b>${me.knowledge}</b></span><span class="chip-s" title="Điểm diễn đạt (gợi ý giúp đồng đội)">${icon('mic')}<b>${me.express}</b></span>${me.streak >= 2 ? `<span class="chip-s streak" title="Chuỗi đoán đúng">${icon('bolt')}<b>${me.streak}</b></span>` : ''}<span class="me-mini">${avatarSvg(me.look.avatar, 34, COLORS[me.look.color ?? 0], me.items)}</span>`;
}
function renderTeamTag() {
  const t = me?.team; const el = $('#teamTag');
  if (!t) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden'); el.style.setProperty('--tc', t.color);
  el.innerHTML = `${teamIcon(t.icon, 18)}<b>Đội ${esc(t.name)}</b><span>${t.score} điểm</span>`;
  stage?.setTeams([{ team: t.id, name: t.name, color: t.color, icon: t.icon, score: t.score }]);
}
function teamIcon(key, size = 24, col = '#fff') {
  const c = document.createElement('canvas'); c.width = c.height = size * 2; const x = c.getContext('2d'); drawIcon(x, key, size, size, size * 0.8, col);
  return `<img class="t-ico" src="${c.toDataURL()}" width="${size}" height="${size}" alt="">`;
}
function onNewRole() {
  if (!tv || tv.waiting) return;
  vibrate(tv.role === 'giver' ? [40, 60, 40] : 30);
  if (tv.role === 'giver') { sfx.cardOpen?.(); stage?.say(tv.solo ? '' : 'Em là người gợi ý! Nhìn kỹ từ cấm nhé!', 3200); }
  else if (!tv.solo) stage?.say(`${tv.giver?.name || 'Bạn'} đang gợi ý. Tập trung nào!`, 3000);
}

// ================= Giai đoạn =================
let timerTick = null;
function onPhase(p) {
  if (p.serverNow) offset = p.serverNow - Date.now();
  const prev = ph; ph = p; const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  document.body.dataset.phase = p.phase;
  $('#hRound').textContent = p.total && p.round && ['clue', 'guess', 'feedback'].includes(p.phase) ? `Lượt ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#hPhase').textContent = p.paused ? 'Tạm dừng' : (T.PHASES[p.phase] || p.name || '');
  clearInterval(timerTick); lastTick = -1; const dur = Math.max(1000, (p.until || 0) - serverNow());
  const tt = () => {
    const l = p.until && !p.paused ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null;
    const show = l != null && ['lobby', 'intro', 'clue', 'guess', 'feedback'].includes(p.phase);
    $('#hTimer').textContent = show ? `${l}s` : ''; $('#hTimer').classList.toggle('low', show && l <= 5 && ['clue', 'guess'].includes(p.phase));
    if (['clue', 'guess'].includes(p.phase)) stage?.setTimer(l); else stage?.setTimer(null);
    if (show && l <= 5 && l > 0 && l !== lastTick && ['clue', 'guess'].includes(p.phase)) { lastTick = l; sfx.countdown?.(l); }
    const bar = $('#tBar'); if (bar) bar.style.width = p.until && !p.paused ? `${Math.max(0, Math.min(100, (p.until - serverNow()) / dur * 100))}%` : '100%';
  };
  tt(); timerTick = setInterval(tt, 250);
  renderStats();
  const mode = T.MODES[p.mode] || T.MODES.taboo;
  if (stage) { stage.setMode(p.mode || 'taboo', mode.color); stage.setPhase(p.phase, { round: p.round, modeName: mode.name, rows: p.feedback?.rows?.filter(r => !me?.team || r.team === me.team.id) }); }
  if (p.paused) { showOverlay(`<div class="panel holo center"><h2>${icon('pause')} Tạm dừng</h2><p>Thầy cô đang tạm dừng chương trình. Vai và điểm của em vẫn được giữ nguyên.</p></div>`, 'pause'); return; }
  $('#turnView').classList.toggle('hidden', !['clue', 'guess'].includes(p.phase));
  switch (p.phase) {
    case 'lobby': showOverlay(lobbyHtml(), 'lobby'); playMusic('show'); if (changed) stage?.say('Chào mừng đến với Mật Ngữ Cấm! Chờ thầy cô bắt đầu nhé.', 4000); break;
    case 'intro': if (changed) { sfx.fanfare?.(); stage?.say(T.MC_LINES.intro, 6000); } showOverlay(introHtml(p), 'intro'); playMusic('show'); break;
    case 'clue': case 'guess':
      hideOverlay();
      if (changed) {
        if (p.phase === 'clue') { tvSig = ''; if (p.event) { if (p.event.includes('three')) { toast(T.EVENTS.three.line, 'ok'); sfx.boing?.(); } if (p.event.includes('swap')) toast(T.EVENTS.swap.line, 'ok'); } }
        else { sfx.whoosh?.(); vibrate(25); }
      }
      playMusic(p.phase === 'guess' ? 'think' : 'show'); tvSig = ''; if (me) onSelf(me); break;
    case 'feedback': if (changed) { cue('reveal'); sfx.flip?.(); } playMusic('show'); showFeedback(); break;
    case 'summary': if (changed) sfx.reveal?.(); showSummary(p); playMusic('results'); break;
    case 'results': case 'ended': if (changed) { cue('victory'); } if (finalData) showFinal(); else showOverlay(`<div class="panel holo center"><h2>Đang tổng kết…</h2></div>`); playMusic('results'); break;
  }
}
function lobbyHtml() {
  const m = me;
  return `<div class="panel holo center lobby-card"><div class="me-av">${m ? avatarSvg(m.look.avatar, 92, COLORS[m.look.color ?? 0], m.items) : ''}</div>
    <h2>${m ? esc(m.name) : 'Đã vào phòng'}</h2><p>Em đã lên sân khấu! Khi bắt đầu, hệ thống sẽ <b>tự chia đội</b> và <b>luân phiên vai</b> người gợi ý.</p>
    <div class="rule-mini"><span>${icon('mic')} Gợi ý: <b>không dùng từ cấm</b></span><span>${icon('target')} Đoán: tối đa <b>3 lần</b></span><span>${icon('heart')} Không ai bị loại</span></div></div>`;
}
function introHtml(p) {
  const t = me?.team; const team = (p.intro?.teams || p.teams || []).find(x => t && x.id === t.id);
  const plan = (p.intro?.plan || []).map((x, i) => { const m = T.MODES[x.mode] || T.MODES.taboo; return `<span class="mode-pill" style="--mc:${m.color}">${i + 1}. ${esc(m.name)}${x.event ? ' ★' : ''}</span>`; }).join('');
  return `<div class="panel holo center intro-card">
    ${t ? `<div class="team-hero" style="--tc:${t.color}">${teamIcon(t.icon, 40)}<div><small>Đội của em</small><b>${esc(t.name)}</b></div></div>
    <div class="mates">${(team?.members || []).map(x => `<span class="mate">${avatarSvg(x.avatar, 40, COLORS[x.color ?? 0])}<i>${esc(x.name)}</i></span>`).join('')}</div>` : ''}
    <ol class="how"><li><b>Người gợi ý</b> thấy từ khóa bí mật và các <b class="ban">từ cấm</b>, gõ lời gợi ý.</li><li><b>Đồng đội</b> đọc gợi ý và đoán từ khóa (tối đa 3 lần).</li><li>Hết lượt: công bố từ khóa và giải thích. Vai tự động đổi!</li></ol>
    ${plan ? `<div class="plan">${plan}</div>` : ''}</div>`;
}

// ================= Màn lượt chơi =================
function modeBar(m) {
  const M = T.MODES[m] || T.MODES.taboo;
  return `<div class="mode-bar" style="--mc:${M.color}"><b>${esc(M.name)}</b><span>${esc(tv.role === 'giver' ? M.giver : M.guesser)}</span><i class="tbar"><i id="tBar"></i></i></div>`;
}
function matesHtml() {
  return `<div class="mates-row">${(tv.mates || []).map(m => `<span class="mt ${m.giver ? 'giver' : ''} ${m.ok ? 'ok' : m.done ? 'done' : ''} ${m.connected ? '' : 'off'}" title="${esc(m.name)}">${avatarSvg(m.avatar, 34, COLORS[m.color ?? 0])}<i>${m.giver ? icon('mic') : m.ok ? icon('check') : m.tries ? m.tries : ''}</i><small>${esc(m.name)}</small></span>`).join('')}</div>`;
}
function renderTurn() {
  const box = $('#turnView');
  if (!tv) { box.innerHTML = `<div class="panel holo center"><h3>Đang chờ lượt tiếp theo…</h3><p class="muted">Em sẽ tham gia đội ở lượt sau.</p></div>`; return; }
  if (tv.waiting) { box.innerHTML = `<div class="panel holo center"><h3>Đội của em nghỉ lượt này</h3></div>`; return; }
  if (tv.role === 'giver') renderGiver(box); else renderGuesser(box);
  renderMath(box);
}
function updateTurn() {
  if (!tv || tv.waiting) return;
  const cl = $('#clueList'); if (cl) cl.innerHTML = cluesHtml();
  const mr = $('#matesBox'); if (mr) mr.innerHTML = matesHtml();
  if (tv.role === 'giver') { const c = $('#clueCount'); if (c) c.textContent = `${tv.sent}/${tv.maxClues}`; const b = $('#btnClue'); if (b) b.disabled = tv.sent >= tv.maxClues || sending; }
  else updateGuessUI();
  renderMath($('#turnView'));
}
function cluesHtml() {
  const list = tv.clues || [];
  if (!list.length) return tv.role === 'giver' ? `<p class="muted small center">Chưa có lời gợi ý nào được gửi.</p>` : `<div class="wait-clue"><span class="dots"><i></i><i></i><i></i></span>${esc(tv.giver?.name || 'Người gợi ý')} đang nghĩ lời gợi ý…</div>`;
  return list.map((c, i) => `<div class="clue-bubble ${c.auto ? 'auto' : ''}" style="--d:${i * 0.05}s"><b>${i + 1}</b><span>${rich(c.text, { inline: true })}</span></div>`).join('');
}

// ---- người gợi ý
function renderGiver(box) {
  const c = tv.card; const M = T.MODES[c.mode] || T.MODES.taboo;
  box.innerHTML = `${modeBar(c.mode)}
    <div class="secret-card" style="--mc:${M.color}">
      <div class="sc-top">${icon('lock')} Từ khóa bí mật · chỉ em nhìn thấy</div>
      <div class="sc-word">${esc(c.word)}</div>
      ${c.mode === 'image' && c.media ? `<div class="sc-media">${mediaHtml(c.media)}</div>` : ''}
      ${c.mode === 'code' && c.code ? `<pre class="sc-code"><code>${esc(c.code)}</code></pre>` : ''}
      ${(c.banned || []).length ? `<div class="sc-ban"><small>TỪ CẤM</small>${c.banned.map(b => `<span class="ban-chip">${esc(b)}</span>`).join('')}</div>` : ''}
      <p class="sc-note">Không dùng từ khóa, từ cấm hay một phần của từ khóa – kể cả khi viết không dấu.</p>
    </div>
    <div class="clue-form panel holo">
      <label class="f" for="clueIn">Lời gợi ý của em <span class="muted" id="clueCount">${tv.sent}/${tv.maxClues}</span></label>
      <textarea class="input" id="clueIn" rows="2" maxlength="${T.DEFAULTS.clueMax}" placeholder="${c.mode === 'three' ? 'Tối đa 3 từ…' : c.mode === 'example' ? 'Kể một ví dụ thực tế…' : c.mode === 'code' ? 'Đoạn mã này dùng để…' : 'Diễn đạt bằng cách của em…'}">${esc(draft)}</textarea>
      <div class="clue-live" id="clueLive"></div>
      <div class="row"><button class="btn neon lg grow" id="btnClue">${icon('mic')} Gửi gợi ý</button></div>
    </div>
    <div class="clue-list giver" id="clueList">${cluesHtml()}</div>
    <div id="matesBox">${matesHtml()}</div>`;
  const inp = $('#clueIn');
  inp.oninput = () => { draft = inp.value; liveCheck(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendClue(); } };
  $('#btnClue').onclick = sendClue; $('#btnClue').disabled = tv.sent >= tv.maxClues;
  liveCheck();
}
// kiểm tra trước ngay trên máy (máy chủ vẫn là nơi quyết định)
function liveCheck() {
  const el = $('#clueLive'); if (!el || !tv?.card) return;
  const text = draft.trim(); if (!text) { el.innerHTML = ''; return; }
  const hits = T.findBanned(text, T.bannedList({ word: tv.card.word, banned: tv.card.banned, alts: [] }));
  const wc = T.wordCount(text);
  const parts = [];
  if (hits.length) parts.push(`<span class="warn">${icon('flag')} Có từ cấm: ${hits.map(h => `<b>${esc(h)}</b>`).join(', ')}</span>`);
  if (tv.card.mode === 'three') parts.push(`<span class="${wc > 3 ? 'warn' : 'okc'}">${wc}/3 từ</span>`);
  if (!parts.length) parts.push(`<span class="okc">${icon('check')} Không thấy từ cấm</span>`);
  el.innerHTML = parts.join(' ');
}
function sendClue() {
  if (sending || !tv || tv.role !== 'giver') return;
  const text = ($('#clueIn')?.value || '').trim(); if (!text) return toast('Em hãy nhập lời gợi ý', 'err');
  sending = true; $('#btnClue').disabled = true;
  sock.emit('player:clue', { round: tv.round, text }, (r) => {
    sending = false; const b = $('#btnClue'); if (b) b.disabled = tv.sent >= tv.maxClues;
    if (r.error) return toast(r.error, 'err');
    if (r.ok) { draft = ''; const i = $('#clueIn'); if (i) { i.value = ''; i.focus(); } liveCheck(); sfx.clueIn?.(); vibrate(20); return; }
    if (r.reason === 'banned') { cue('taboo'); vibrate([80, 40, 80]); stage?.fx({ type: 'whistle' }); whistleCard(r.hits || []); }
    else sfx.nope?.();
    const live = $('#clueLive'); if (live) live.innerHTML = `<span class="warn">${esc(r.message)}</span>`;
    if (r.reason !== 'banned') toast(r.message, 'err');
  });
}
function whistleCard(hits) {
  burst('foul', `<b>TUÝT!</b><span>Từ cấm: ${hits.map(esc).join(', ')}</span><small>Diễn đạt lại nhé – không bị trừ điểm</small>`);
  $$('.ban-chip').forEach(ch => { if (hits.some(h => T.fold(h) === T.fold(ch.textContent))) { ch.classList.remove('hit'); void ch.offsetWidth; ch.classList.add('hit'); } });
}

// ---- người đoán
function renderGuesser(box) {
  const solo = tv.solo;
  box.innerHTML = `${modeBar(tv.mode)}
    ${!solo ? `<div class="giver-line">${tv.giver ? avatarSvg(tv.giver.avatar, 40) : ''}<span>Người gợi ý: <b>${esc(tv.giver?.name || '…')}</b></span></div>` : ''}
    ${solo && tv.media ? `<div class="sc-media small">${mediaHtml(tv.media)}</div>` : ''}
    ${solo && tv.code ? `<pre class="sc-code"><code>${esc(tv.code)}</code></pre>` : ''}
    ${solo && tv.letters ? `<div class="letters">${tv.letters.map(n => `<span>${'<i></i>'.repeat(Math.min(n, 12))}</span>`).join('')}</div>` : ''}
    <div class="clue-list" id="clueList">${cluesHtml()}</div>
    <div class="guess-form panel holo" id="guessForm"></div>
    <div id="matesBox">${solo ? '' : matesHtml()}</div>`;
  updateGuessUI();
}
function updateGuessUI() {
  const f = $('#guessForm'); if (!f) return;
  const mine = tv.mine || { tries: [], ok: false }; const left = tv.maxGuesses - mine.tries.length;
  const dots = Array.from({ length: tv.maxGuesses }, (_, i) => `<i class="${i < mine.tries.length ? (mine.ok && i === mine.tries.length - 1 ? 'ok' : 'no') : ''}"></i>`).join('');
  const tries = mine.tries.length ? `<div class="tries">${mine.tries.map((t, i) => `<span class="${mine.ok && i === mine.tries.length - 1 ? 'ok' : 'no'}">${esc(t)}</span>`).join('')}</div>` : '';
  const sig = [ph?.phase, mine.ok, mine.tries.length, (tv.clues || []).length > 0].join('|');
  if (f.dataset.sig === sig) return; f.dataset.sig = sig;
  if (mine.ok) { f.innerHTML = `<div class="got"><b>${icon('check')} CHÍNH XÁC!</b><span>+${mine.points} điểm kiến thức</span><small>Chờ đồng đội và công bố giải thích nhé.</small></div>${tries}`; return; }
  if (left <= 0) { f.innerHTML = `<div class="got no"><b>Hết lượt đoán</b><small>Không sao! Xem giải thích khi công bố từ khóa nhé.</small></div>${tries}`; return; }
  const can = ph?.phase === 'guess' && (tv.clues || []).length > 0;
  f.innerHTML = `<label class="f" for="guessIn">Em đoán từ khóa là… <span class="tdots">${dots}</span></label>
    <div class="row"><input class="input grow" id="guessIn" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${can ? 'Nhập từ khóa' : ph?.phase === 'clue' ? 'Đọc gợi ý trước, sắp được đoán…' : 'Chờ lời gợi ý đầu tiên…'}" ${can ? '' : 'disabled'} value="${esc(guessDraft)}"><button class="btn gold lg" id="btnGuess" ${can ? '' : 'disabled'}>Đoán</button></div>
    <div class="guess-msg" id="guessMsg"></div>${tries}`;
  const inp = $('#guessIn');
  inp.oninput = () => { guessDraft = inp.value; };
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); sendGuess(); } };
  $('#btnGuess').onclick = sendGuess;
  if (can && !matchMedia('(pointer: coarse)').matches) inp.focus();
}
function sendGuess() {
  if (sending || !tv || tv.role !== 'guesser') return;
  const text = ($('#guessIn')?.value || '').trim(); if (!text) return toast('Em hãy nhập đáp án', 'err');
  sending = true; $('#btnGuess').disabled = true;
  sock.emit('player:guess', { round: tv.round, text }, (r) => {
    sending = false; const b = $('#btnGuess'); if (b) b.disabled = false;
    if (r.error) return toast(r.error, 'err');
    const msg = $('#guessMsg');
    if (r.ok) { guessDraft = ''; cue('bingo'); sfx.correct?.(); vibrate([30, 40, 30]); burst('ok', `<b>${CHEER[Math.floor(Math.random() * CHEER.length)]}</b><span>+${r.points}</span>`); stage?.fx({ type: 'correct' }); return; }
    if (r.close) { if (msg) msg.innerHTML = `<span class="close">${esc(r.message)}</span>`; sfx.encourage?.(); return; }
    guessDraft = ''; const i = $('#guessIn'); if (i) { i.value = ''; i.focus(); }
    sfx.nope?.(); vibrate(60); if (msg) msg.innerHTML = `<span class="no">${esc(r.message)}</span>`;
    const g = $('#guessForm'); g?.classList.remove('shake'); void g?.offsetWidth; g?.classList.add('shake');
  });
}
function onTeamFx(e) {
  if (e.type === 'whistle') { cue('taboo'); stage?.fx({ type: 'whistle' }); if (tv?.role !== 'giver') toast('Tuýt! Người gợi ý vừa chạm từ cấm – đang diễn đạt lại…', 'err'); }
  if (e.type === 'clue') { sfx.clueIn?.(); vibrate(15); }
  if (e.type === 'correct' && e.name !== me?.name) { sfx.item?.(); stage?.fx({ type: 'correct' }); }
  if (e.type === 'swap') { sfx.swapRole?.(); toast(`Đổi vai: ${e.name} trở thành người gợi ý!`, 'ok'); }
}

// ================= Công bố, tổng kết, kết quả =================
function showFeedback() {
  const d = fb && fb.round === ph?.round ? fb : null;
  if (!d) { showOverlay(`<div class="panel holo center"><h2>Công bố từ khóa</h2><p class="muted">Xem màn hình lớn nhé!</p></div>`, 'reveal'); return; }
  const M = T.MODES[d.mode] || T.MODES.taboo;
  const mine = d.mine; const giver = d.role === 'giver';
  let res = '';
  if (giver) res = `<div class="res ${d.correct ? 'ok' : ''}"><b>${d.correct}/${d.total}</b> đồng đội đoán đúng nhờ gợi ý của em${d.correct ? ` · +${Math.round(d.correct / Math.max(1, d.total) * 100)}% điểm thẻ` : ''}</div>`;
  else if (mine?.ok) res = `<div class="res ok">${icon('check')} Em đoán đúng sau ${mine.tries.length} lần · +${mine.points} điểm</div>`;
  else res = `<div class="res">${mine?.tries?.length ? 'Chưa đoán đúng lần này' : 'Em chưa gửi đáp án'} – không sao, cùng xem giải thích!</div>`;
  showOverlay(`<div class="reveal-card" style="--mc:${M.color};--tc:${d.color}">
      <div class="rc-flip"><div class="rc-face">
        <small>${esc(M.name)} · Đội ${esc(d.teamName)}</small>
        <div class="rc-word">${esc(d.word)}</div>
        ${d.alts?.length ? `<div class="rc-alts">Cũng chấp nhận: ${d.alts.map(esc).join(', ')}</div>` : ''}
        ${d.media ? `<div class="sc-media small">${mediaHtml(d.media)}</div>` : ''}
        ${d.code ? `<pre class="sc-code"><code>${esc(d.code)}</code></pre>` : ''}
        ${d.explanation ? `<div class="rc-exp">${icon('book')} ${rich(d.explanation)}</div>` : ''}
        ${res}
        ${d.clues?.length ? `<div class="rc-clues"><small>Gợi ý của ${esc(d.giver?.name || 'đội')}:</small>${d.clues.map(c => `<span>“${esc(c)}”</span>`).join('')}</div>` : ''}
        <div class="rc-team"><b>${d.correct}/${d.total}</b> bạn trong đội đoán đúng${d.fouls ? ` · ${d.fouls} lần chạm từ cấm` : ''}</div>
      </div></div></div>`, 'reveal');
  renderMath($('#ov'));
  if (mine?.item) setTimeout(() => { sfx.item?.(); toast(`Nhận huy hiệu: ${T.ITEMS[mine.item]?.name || ''}`, 'ok'); }, 900);
}
function showSummary(p) {
  const s = p.summary; if (!s) return;
  const missed = (s.cards || []).filter(c => c.rate < 50).slice(0, 6);
  showOverlay(`<div class="panel holo center sum-card"><small class="muted">Tổng kết kiến thức</small><h2>${esc(s.classTitle)}</h2>
    <div class="big-rate"><b>${s.rate}%</b><span>lượt đoán đúng của cả lớp</span></div>
    ${missed.length ? `<h3>Cùng ôn lại các từ khóa khó</h3><div class="miss-list">${missed.map(c => `<div class="miss"><b>${esc(c.word)}</b><span>${rich(c.explanation || '', { inline: true })}</span><i>${c.rate}% đoán đúng</i></div>`).join('')}</div>` : `<p>Cả lớp đã đoán được hầu hết các từ khóa. Tuyệt vời!</p>`}</div>`, 'summary');
  renderMath($('#ov'));
}
function showFinal() {
  const d = finalData; if (!d) return;
  const words = (d.words || []).map(w => `<div class="fw ${w.correct ? 'ok' : ''}"><b>${esc(w.word)}</b><span>${w.correct}/${w.total}</span></div>`).join('');
  const tot = Math.max(1, d.knowledge + d.express);
  showOverlay(`<div class="panel holo center final-card"><div class="me-av">${avatarSvg(d.avatar, 100, COLORS[d.color ?? 0], d.items)}</div>
    <h2>${esc(d.name)}</h2>
    ${d.titles?.length ? `<div class="titles">${d.titles.map(t => `<span class="title-badge">${icon('trophy')} ${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="two-bars"><div><small>Kiến thức (đoán đúng)</small><b>${d.knowledge}</b><i style="width:${d.knowledge / tot * 100}%"></i></div><div><small>Diễn đạt (gợi ý giúp đồng đội)</small><b>${d.express}</b><i class="ex" style="width:${d.express / tot * 100}%"></i></div></div>
    <div class="fstats"><span>Hạng <b>${d.rank}</b>/${d.players}</span><span>Đoán đúng <b>${d.correct}</b>/${d.guessTurns}</span><span>Giúp đồng đội <b>${d.helped}</b>/${d.helpedOf}</span>${d.teamInfo ? `<span style="--tc:${d.teamInfo.color}" class="tchip">Đội ${esc(d.teamInfo.name)} · hạng ${d.teamRank}/${d.teams}</span>` : ''}</div>
    ${d.items?.length ? `<div class="items">${d.items.map(k => `<span>${esc(T.ITEMS[k]?.name || k)}</span>`).join('')}</div>` : ''}
    ${words ? `<h3>Từ khóa của đội em</h3><div class="fwords">${words}</div>` : ''}
    <p class="muted">${esc(d.classTitle || '')} · Cả lớp đoán đúng ${d.classRate}%</p>
    ${practice ? `<button class="btn neon" onclick="location.reload()">Luyện tiếp</button>` : ''}</div>`, 'final');
}

// ================= Tiện ích giao diện =================
function burst(kind, html) { const b = $('#burst'); b.className = 'burst ' + kind; b.innerHTML = html; void b.offsetWidth; b.classList.add('show'); clearTimeout(burst.t); burst.t = setTimeout(() => b.classList.add('hidden'), 1700); }
function showOverlay(html, cls = '') { const o = $('#ov'); o.className = 'overlay ' + cls; o.innerHTML = html; o.classList.remove('hidden'); }
function hideOverlay() { $('#ov').classList.add('hidden'); }
function vibrate(ms) { try { if (!audioSettings.calm) navigator.vibrate?.(ms); } catch { /* bỏ qua */ } }
function openSettings() {
  const s = audioSettings; $('#sheet').classList.remove('hidden');
  $('#sheetBody').innerHTML = `<h2>Cài đặt</h2>
    <label class="f">Âm lượng nhạc nền</label><input type="range" min="0" max="1" step="0.05" value="${s.music}" id="stMusic">
    <label class="f">Âm lượng hiệu ứng</label><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" id="stSfx">
    <label class="tog"><input type="checkbox" id="stCalm" ${s.calm ? 'checked' : ''}> Giảm hiệu ứng nhấp nháy và rung</label>`;
  $('#stMusic').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
  $('#stSfx').oninput = (e) => { ensureAudio(); setVolume('sfx', +e.target.value); sfx.select(); };
  $('#stCalm').onchange = (e) => { setCalm(e.target.checked); document.body.classList.toggle('calm', e.target.checked); };
}
document.body.classList.toggle('calm', !!audioSettings.calm);

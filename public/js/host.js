// Màn hình trình chiếu – Mật Ngữ Cấm: sân khấu gameshow toàn màn hình, MC robot dẫn chương trình (giọng đọc tiếng Việt nếu máy có),
// khu vực từng đội với tiến độ đoán đúng theo thời gian thực, bảng lời gợi ý để giáo viên kiểm duyệt (ẩn lời gợi ý chưa phù hợp).
// Màn hình lớn KHÔNG bao giờ hiện từ khóa khi lượt chưa kết thúc. Công bố từ khóa + giải thích, tổng kết, danh hiệu.
import { io } from '/socket.io/socket.io.esm.min.js';
import * as T from './shared/taboo.mjs';
import { $, $$, esc, api, toast, icon, copyText, rich, renderMath, confirmBox, mediaHtml } from './common.js';
import { sfx, cue, playMusic, audioSettings, setMuted, setVolume, ensureAudio, speak, stopSpeak, setVoice, hasVoice } from './audio.js';
import { avatarSvg, COLORS } from './art.js';
import { StageView, drawIcon } from './stage.js';

const code = new URLSearchParams(location.search).get('code');
if (!code) location.href = '/giao-vien';
let st = null, ph = null, offset = 0, info = null, roster = [], timerInt = null, lastTick = -1, sideSig = '';
const serverNow = () => Date.now() + offset;
const nameOf = (id) => st?.players.find(p => p.id === id)?.name || roster.find(p => p.id === id)?.name || '';

const stage = new StageView($('#stageCanvas'), { mode: 'host' });
function mcRead(text, bubble = true) {
  const t = T.speakable(text); if (!t) return;
  if (bubble) stage.say(t.length > 110 ? t.slice(0, 107).replace(/\s+\S*$/, '') + '…' : t, Math.min(9000, 1500 + t.length * 55));
  speak(t, { onStart: () => { stage.mc.talkUntil = performance.now() + 60000; }, onEnd: () => { stage.mc.talkUntil = 0; } });
}
const iconCache = new Map();
function teamIcon(key, size = 24, col = '#fff') {
  const k = key + size + col; if (iconCache.has(k)) return iconCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = size * 2; drawIcon(c.getContext('2d'), key, size, size, size * 0.8, col);
  const h = `<img class="t-ico" src="${c.toDataURL()}" width="${size}" height="${size}" alt="">`; iconCache.set(k, h); return h;
}

// ================= Kết nối & điều khiển âm thanh =================
const soundIco = () => { $('#bSound').innerHTML = icon(audioSettings.muted ? 'mute' : 'sound'); }; soundIco();
const voiceIco = () => { $('#bVoice').innerHTML = icon('mic'); $('#bVoice').classList.toggle('off', !audioSettings.voice); $('#bVoice').title = audioSettings.voice ? 'Giọng đọc MC: bật' : 'Giọng đọc MC: tắt'; }; voiceIco();
$('#bSound').onclick = () => { ensureAudio(); setMuted(!audioSettings.muted); soundIco(); if (audioSettings.muted) stopSpeak(); };
$('#bVoice').onclick = () => { setVoice(!audioSettings.voice); voiceIco(); if (audioSettings.voice && !hasVoice()) toast('Máy này chưa có giọng đọc tiếng Việt – MC sẽ nói bằng bong bóng chữ.', ''); };
$('#bVol').value = audioSettings.music; $('#bVol').oninput = (e) => { ensureAudio(); setVolume('music', +e.target.value); };
$('#bFull').innerHTML = icon('full'); $('#bFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
document.addEventListener('pointerdown', () => { ensureAudio(); if (ph) musicFor(ph); }, { once: true });

const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => socket.emit('host:join', code, (r) => { if (r?.error) { toast(r.error, 'err'); setTimeout(() => { location.href = '/giao-vien'; }, 2000); } }));
socket.on('disconnect', () => toast('Mất kết nối máy chủ – đang kết nối lại…', 'err'));
api(`/api/rooms/${code}/info`).then(r => { info = r; $('#qrImg').src = r.qr; $('#qrBig').src = r.qr; $('#joinHost').textContent = r.url.replace(/^https?:\/\//, '').replace(/\?.*/, ''); $('#bigCode').textContent = r.code; $('#qrCode2').textContent = r.code; $('#tCode').textContent = r.code; }).catch(e => toast(e.message, 'err'));
$('#bQrBig').onclick = () => $('#qrFull').classList.remove('hidden');
$('#qrFull').onclick = () => $('#qrFull').classList.add('hidden');
$('#bCopy').onclick = () => { if (info) copyText(info.url).then(() => toast('Đã sao chép đường link', 'ok')); };

socket.on('state', (s) => {
  const prevN = st?.players.length || 0; st = s;
  $('#tPlayers').textContent = s.connectedCount;
  if (s.players.length > prevN && s.phase === 'lobby') sfx.select();
  renderLobby(); renderControls(); updateStageTeams();
  if (['clue', 'guess'].includes(s.phase) && s.turn_) renderSide(s.turn_);
});
socket.on('roster', (l) => { roster = l; renderLobby(); });
socket.on('phase', (p) => { const prev = ph; ph = p; offset = p.serverNow - Date.now(); onPhase(p, prev); });
socket.on('fx', (e) => {
  stage.fx(e);
  const tn = st?.teams?.find(t => t.id === e.team);
  if (e.type === 'whistle') feed(`Tuýt! Đội ${tn ? tn.name : ''} chạm từ cấm – diễn đạt lại nào!`, 'foul');
  else if (e.type === 'correct') { feed(`${e.name} (đội ${tn ? tn.name : ''}) đã hiểu ý!`, 'ok'); }
  else if (e.type === 'event') { feed(e.line, 'event'); mcRead(e.line, false); }
  else if (e.type === 'funny') feed(`Có bạn đoán: “${e.text}”… MC bật cười!`, 'funny');
});

// ================= Giai đoạn =================
function musicFor(p) {
  const m = { lobby: 'show', intro: 'show', clue: 'show', guess: 'think', feedback: 'show', summary: 'results', results: 'results', ended: 'results' }[p.phase] ?? null;
  playMusic(p.paused ? 'think' : m);
}
function onPhase(p, prev) {
  const changed = !prev || prev.phase !== p.phase || prev.round !== p.round;
  const M = T.MODES[p.mode] || T.MODES.taboo;
  document.body.dataset.phase = p.phase;
  $('#tPhase').textContent = p.paused ? 'Tạm dừng' : (T.PHASES[p.phase] || p.name || '');
  $('#tRound').textContent = p.total && p.round && ['clue', 'guess', 'feedback'].includes(p.phase) ? `Lượt ${Math.min(p.round, p.total)}/${p.total}` : '';
  $('#tModeBox').classList.toggle('hidden', !['clue', 'guess', 'feedback'].includes(p.phase)); $('#tMode').textContent = M.name; $('#tModeBox').style.setProperty('--mc', M.color);
  ['lobby', 'intro', 'side', 'summary', 'results'].forEach(id => $('#' + id).classList.add('hidden'));
  stage.setMode(p.mode || 'taboo', M.color);
  if (changed) stage.setPhase(p.phase, { round: p.round, modeName: M.name, rows: p.feedback?.rows });
  stage.setPanel(['clue', 'guess', 'feedback'].includes(p.phase) ? 0.34 : 0);
  musicFor(p);
  clearInterval(timerInt); lastTick = -1;
  const tick = () => {
    const l = p.until && !p.paused ? Math.max(0, Math.ceil((p.until - serverNow()) / 1000)) : null;
    const show = l != null && p.phase !== 'ended';
    $('#tTimerBox').classList.toggle('hidden', !show); $('#tTimer').textContent = l ?? '';
    $('#tTimerBox').classList.toggle('low', show && l <= 5 && ['clue', 'guess'].includes(p.phase));
    stage.setTimer(['clue', 'guess'].includes(p.phase) ? l : null);
    if (show && l <= 5 && l > 0 && l !== lastTick && ['clue', 'guess'].includes(p.phase)) { lastTick = l; sfx.countdown?.(l); }
  };
  tick(); timerInt = setInterval(tick, 250);
  renderControls();
  if (p.paused) { stage.say('Tạm dừng một chút nhé!', 3000); }
  switch (p.phase) {
    case 'lobby': $('#lobby').classList.remove('hidden'); renderLobby(); break;
    case 'intro': showIntro(p); if (changed) { sfx.fanfare?.(); setTimeout(() => mcRead(T.MC_LINES.intro), 600); } break;
    case 'clue': case 'guess':
      $('#side').classList.remove('hidden'); sideSig = ''; if (p.host) renderSide(p.host);
      if (changed && p.phase === 'clue') { if (p.clue?.lead) setTimeout(() => mcRead(p.clue.lead), 1500); stage.setShot('box', 2600); }
      if (changed && p.phase === 'guess') { sfx.whoosh?.(); stage.say(p.mode === 'rush' ? 'Siêu tốc! Mười giây!' : 'Bắt đầu suy luận!', 2200); }
      break;
    case 'feedback': $('#side').classList.remove('hidden'); showFeedback(p.feedback); if (changed) { cue('reveal'); readReveal(p.feedback); } break;
    case 'summary': showSummary(p.summary); if (changed) { sfx.reveal?.(); if (p.summary) setTimeout(() => mcRead(`Cả lớp đoán đúng ${p.summary.rate} phần trăm. Danh hiệu: ${p.summary.classTitle}!`), 800); } break;
    case 'results': case 'ended': showResults(p.results); if (changed && p.phase === 'results') { cue('victory'); readTitles(p.results); } break;
  }
}
function showIntro(p) {
  const d = p.intro || {}; const teams = d.teams || p.teams || [];
  const plan = (d.plan || []).map((x, i) => { const m = T.MODES[x.mode] || T.MODES.taboo; return `<div class="pl-step" style="--mc:${m.color}"><b>${i + 1}</b><span>${esc(m.name)}</span>${x.event ? `<i>${x.event.includes('three') ? 'Bất ngờ: Ba từ' : ''}${x.event.includes('swap') ? ' Đổi vai' : ''}</i>` : ''}</div>`; }).join('');
  $('#intro').classList.remove('hidden');
  $('#intro').innerHTML = `<div class="panel holo intro-panel"><h2>Các đội đã sẵn sàng!</h2>
    <div class="team-grid">${teams.map(t => `<div class="tcard" style="--tc:${t.color}"><div class="th">${teamIcon(t.icon, 30)}<b>${esc(t.name)}</b><span>${t.members.length} bạn</span></div><div class="tm">${t.members.map(m => `<span>${avatarSvg(m.avatar, 34, COLORS[m.color ?? 0])}<i>${esc(m.name)}</i></span>`).join('')}</div></div>`).join('')}</div>
    <div class="rules3"><div>${icon('lock')}<b>Người gợi ý</b> thấy từ khóa bí mật và từ cấm</div><div>${icon('mic')}<b>Gợi ý</b> không dùng từ cấm – dùng là có còi!</div><div>${icon('target')}<b>Đồng đội</b> đoán, tối đa 3 lần</div><div>${icon('refresh')}<b>Đổi vai</b> tự động sau mỗi lượt</div></div>
    ${plan ? `<div class="plan-row">${plan}</div>` : ''}</div>`;
  stage.setTeams(teams.map(t => ({ team: t.id, name: t.name, color: t.color, icon: t.icon, score: t.score })));
}
// cập nhật bục các đội trên sân khấu
function updateStageTeams() {
  if (!st?.teams?.length) { stage.setTeams([]); return; }
  const tn = st.turn_ && !st.turn_.closed && ['clue', 'guess'].includes(st.phase) ? st.turn_ : null;
  stage.setTeams(st.teams.map(t => { const x = tn?.teams.find(y => y.team === t.id); return { team: t.id, name: t.name, color: t.color, icon: t.icon, score: t.score, correct: x ? x.correct : 0, total: x ? x.total : 0, clues: x ? x.clues.filter(c => !c.hidden && !c.auto).length : 0 }; }));
}
// bảng bên phải: mỗi đội – người gợi ý, lời gợi ý (có nút ẩn để kiểm duyệt), tiến độ. Không có từ khóa.
function renderSide(tn) {
  const sig = JSON.stringify([ph?.phase, tn.round, tn.teams.map(t => [t.giver?.id, t.giver?.connected, t.clues.map(c => c.id + (c.hidden ? 'h' : '')), t.correct, t.total, t.done, t.fouls])]);
  if (sig === sideSig) return; sideSig = sig;
  const M = T.MODES[tn.mode] || T.MODES.taboo;
  $('#side').innerHTML = `<div class="side-head" style="--mc:${M.color}"><b>${esc(M.name)}</b><span>${esc(M.giver)}</span></div>
    <div class="side-list">${tn.teams.map(t => `<div class="steam ${t.correct && t.correct === t.total ? 'all' : ''}" style="--tc:${t.color}">
      <div class="st-h">${teamIcon(t.icon, 22)}<b>${esc(t.name)}</b><span class="st-prog"><i style="width:${t.total ? t.correct / t.total * 100 : 0}%"></i></span><em>${t.correct}/${t.total}</em>${t.fouls ? `<span class="st-foul" title="Số lần chạm từ cấm">${icon('flag')}${t.fouls}</span>` : ''}</div>
      <div class="st-giver">${t.giver ? `${avatarSvg(t.giver.avatar, 26, COLORS[t.giver.color ?? 0])}<span>${esc(t.giver.name)}${t.giver.connected ? '' : ' (mất kết nối)'}</span>` : '<span>Tự luyện</span>'}</div>
      <div class="st-clues">${t.clues.length ? t.clues.map(c => `<div class="st-clue ${c.hidden ? 'hid' : ''}"><span>${esc(c.text)}</span>${c.hidden ? '<small>đã ẩn</small>' : c.auto ? '' : `<button class="mini-btn" data-hide="${c.id}" title="Ẩn lời gợi ý chưa phù hợp">Ẩn</button>`}</div>`).join('') : `<div class="st-wait">Đang nghĩ gợi ý…</div>`}</div>
    </div>`).join('')}</div>`;
  $$('#side [data-hide]').forEach(b => b.onclick = async () => { if (await confirmBox('Ẩn lời gợi ý này khỏi màn hình của đội? Người gợi ý sẽ được nhắc gợi ý lại.', 'Ẩn', false)) Hx('host:hideClue', +b.dataset.hide); });
}
function showFeedback(f) {
  if (!f) return;
  $('#side').innerHTML = `<div class="side-head" style="--mc:#ffd23f"><b>Công bố từ khóa – lượt ${f.round}</b><span>Từ khóa và giải thích của từng đội</span></div>
    <div class="side-list">${f.rows.map(r => `<div class="sreveal" style="--tc:${r.color}"><div class="st-h">${teamIcon(r.icon, 22)}<b>${esc(r.teamName)}</b><em>${r.correct}/${r.total}</em></div>
      <div class="rv-word">${esc(r.word)}</div>${r.explanation ? `<div class="rv-exp">${rich(r.explanation)}</div>` : ''}
      ${r.clues.length ? `<div class="rv-clues">${r.clues.map(c => `“${esc(c)}”`).join(' · ')}</div>` : ''}</div>`).join('')}</div>`;
  renderMath($('#side'));
}
function readReveal(f) {
  if (!f || !f.rows.length) return;
  const best = f.rows.slice().sort((a, b) => b.correct / Math.max(1, b.total) - a.correct / Math.max(1, a.total))[0];
  const words = f.rows.map(r => r.word).slice(0, 4).join(', ');
  setTimeout(() => mcRead(`Từ khóa lượt này: ${words}. ${best && best.correct ? `Đội ${best.teamName} hiểu ý tuyệt vời!` : 'Cùng xem giải thích nhé!'}`), 900);
}
function showSummary(s) {
  if (!s) return;
  $('#summary').classList.remove('hidden');
  const missed = s.cards.filter(c => c.rate < 50);
  $('#summary').innerHTML = `<div class="panel holo sum-panel"><div class="sum-top"><div class="big-rate"><b>${s.rate}%</b><span>lượt đoán đúng của cả lớp</span></div><div><small class="muted">Danh hiệu của lớp${s.className ? ` ${esc(s.className)}` : ''}</small><h2>${esc(s.classTitle)}</h2></div></div>
    <div class="sum-cols"><div><h3>${missed.length ? 'Cùng ôn lại các từ khóa khó' : 'Tất cả từ khóa'}</h3><div class="miss-list">${(missed.length ? missed : s.cards).slice(0, 6).map(c => `<div class="miss"><b>${esc(c.word)}</b><span>${rich(c.explanation || '', { inline: true })}</span><i>${c.rate}% đoán đúng · ${c.teams.map(esc).join(', ')}</i></div>`).join('')}</div></div>
    <div><h3>Mức độ hiểu ý theo thẻ</h3><div class="card-bars">${s.cards.slice().sort((a, b) => b.rate - a.rate).map(c => `<div><span>${esc(c.word)}</span><i style="width:${c.rate}%;--h:${c.rate * 1.2}"></i><b>${c.rate}%</b></div>`).join('')}</div></div></div></div>`;
  renderMath($('#summary'));
}
function showResults(r) {
  if (!r) return;
  $('#results').classList.remove('hidden');
  const tcard = (t) => t.player ? `<div class="who">${avatarSvg(t.player.avatar, 64, COLORS[t.player.color ?? 0], t.player.items)}<b>${esc(t.player.name)}</b><small>Đội ${esc(t.player.team)}</small></div>` : t.team ? `<div class="who" style="--tc:${t.team.color}">${teamIcon(t.team.icon, 54)}<b>Đội ${esc(t.team.name)}</b><small>${t.team.rate}% đoán đúng</small></div>` : '';
  $('#results').innerHTML = `<div class="panel holo res-panel"><h2>${esc(r.classTitle)}</h2>
    <div class="titles4">${r.titles.map((t, i) => `<div class="t4" style="--d:${i * 0.35}s">${icon('trophy')}<h3>${esc(t.name)}</h3>${tcard(t)}<p>${esc(t.desc)}</p></div>`).join('')}</div>
    <div class="res-cols"><div><h3>Xếp hạng đội</h3>${r.teams.map((t, i) => `<div class="rteam" style="--tc:${t.color}"><b>${i + 1}</b>${teamIcon(t.icon, 22)}<span>${esc(t.name)}</span><i>${t.rate}%</i><em>${t.score}</em></div>`).join('')}</div>
    ${r.missed?.length ? `<div><h3>Từ khóa cần ôn lại</h3><div class="miss-list small">${r.missed.slice(0, 5).map(c => `<div class="miss"><b>${esc(c.word)}</b><i>${c.rate}% đoán đúng</i></div>`).join('')}</div></div>` : ''}</div></div>`;
  stage.confetti(800, 300, 200);
}
function readTitles(r) {
  if (!r) return;
  const parts = r.titles.map(t => `${t.name}: ${t.player ? t.player.name : t.team ? 'đội ' + t.team.name : ''}`);
  setTimeout(() => mcRead(`Xin chúc mừng! ${parts.join('. ')}.`), 1200);
}
function renderLobby() {
  if (!st || st.phase !== 'lobby') return;
  const list = st.players;
  $('#plTitle').textContent = list.length ? `${list.length} thí sinh đã lên sân khấu` : 'Đang chờ các thí sinh…';
  $('#estTxt').textContent = `${st.total} lượt · khoảng ${Math.round(st.estimateSec / 60)} phút`;
  const pv = st.preview || [];
  $('#teamPreview').innerHTML = pv.length ? `<span>Sẽ chia thành <b>${pv.length}</b> đội: ${pv.map((n, i) => `<i style="--tc:${T.TEAMS[i % T.TEAMS.length].color}">${n}</i>`).join('')}</span>` : list.length === 1 ? '<span>Cần ít nhất 2 học sinh để chơi theo đội.</span>' : '';
  $('#plist').innerHTML = list.map(p => `<button class="pl ${p.connected ? '' : 'off'}" data-id="${p.id}">${avatarSvg(p.avatar, 40, COLORS[p.color ?? 0], p.items)}<span>${esc(p.name)}</span></button>`).join('');
  $$('#plist .pl').forEach(b => b.onclick = async () => { if (await confirmBox(`Mời ${nameOf(+b.dataset.id)} ra khỏi phòng?`, 'Mời ra')) socket.emit('host:kick', +b.dataset.id); });
  stage.setTeams([]);
}
function feed(text, kind = '') {
  const el = document.createElement('div'); el.className = 'feed-item ' + kind; el.textContent = text;
  const f = $('#feed'); f.prepend(el); while (f.children.length > 4) f.lastChild.remove();
  setTimeout(() => el.classList.add('out'), 5200); setTimeout(() => el.remove(), 6000);
}
function renderControls() {
  if (!st) return; const p = st.phase; const live = ['intro', 'clue', 'guess', 'feedback', 'summary'].includes(p);
  $('#cStart').classList.toggle('hidden', p !== 'lobby'); $('#cStart').disabled = st.players.length < 2;
  $('#cStart').title = st.players.length < 2 ? 'Cần ít nhất 2 học sinh trong phòng' : '';
  $('#cLock').textContent = st.locked ? 'Mở khóa phòng' : 'Khóa phòng';
  $('#cLock').classList.toggle('hidden', ['results', 'ended'].includes(p));
  $('#cPause').classList.toggle('hidden', !['clue', 'guess', 'feedback'].includes(p)); $('#cPause').textContent = st.paused ? 'Tiếp tục' : 'Tạm dừng';
  $('#cNext').classList.toggle('hidden', !live && p !== 'results'); $('#cNext').textContent = p === 'results' ? 'Kết thúc buổi chơi' : p === 'clue' ? 'Chuyển sang đoán' : p === 'guess' ? 'Kết thúc lượt' : 'Bỏ qua bước này';
  $('#cExtend').classList.toggle('hidden', !['clue', 'guess'].includes(p) || st.paused);
  $('#cBoard').classList.toggle('hidden', p === 'lobby' || p === 'ended'); $('#cBoard').textContent = st.leaderboardVisible ? 'Ẩn xếp hạng trên máy HS' : 'Hiện xếp hạng trên máy HS';
  $('#cEnd').classList.toggle('hidden', !live || p === 'summary');
  $('#cReport').classList.toggle('hidden', !['results', 'ended'].includes(p));
}
const Hx = (ev, arg) => new Promise(res => socket.emit(ev, arg, (r) => { if (r?.error) toast(r.error, 'err'); res(r); }));
$('#cStart').onclick = () => { ensureAudio(); Hx('host:start'); };
$('#cLock').onclick = () => Hx('host:lock', !st?.locked);
$('#cPause').onclick = () => Hx(st?.paused ? 'host:resume' : 'host:pause');
$('#cNext').onclick = () => Hx('host:next');
$('#cExtend').onclick = () => Hx('host:extend', 15);
$('#cBoard').onclick = () => Hx('host:leaderboard', !st?.leaderboardVisible);
$('#cEnd').onclick = async () => { if (await confirmBox('Kết thúc sớm? Điểm các em đã có được giữ nguyên, các lượt còn lại sẽ bỏ qua và chuyển sang tổng kết.', 'Kết thúc')) Hx('host:end'); };
$('#cReport').onclick = () => { if (st?.sessionId) window.open(`/giao-vien#bao-cao/${st.sessionId}`, '_blank'); };

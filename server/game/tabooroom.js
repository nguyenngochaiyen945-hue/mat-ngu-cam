// Phòng chơi Mật Ngữ Cấm – Hiểu Ý Đồng Đội
// Nhịp chơi: hướng dẫn → (gợi ý → suy luận → công bố từ khóa) × N lượt → tổng kết kiến thức → kết quả.
// Cả lớp được chia thành các đội 4–6 bạn, MỌI ĐỘI CHƠI CÙNG LÚC. Mỗi lượt, mỗi đội nhận một thẻ từ khóa khác nhau;
// một bạn là người gợi ý (chỉ bạn ấy thấy từ khóa và từ cấm), các bạn còn lại tự suy luận và nhập đáp án riêng.
// Máy chủ kiểm tra từ cấm (không phân biệt hoa thường, có dấu hay không dấu), lọc ngôn từ và chấm đáp án.
// Không ai bị loại; tình huống bất ngờ không bao giờ làm mất điểm đã có.
'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const T = require('../../public/js/shared/taboo.mjs');
const { sanitizeLook, DEFAULT_SETTINGS } = require('./catalog');

const now = () => Date.now();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;
const GRACE_MS = 1200;

const stmt = {
  insPlayer: db.prepare(`INSERT INTO session_players (session_id, player_key, name, student_code, hero, team, joined_at) VALUES (?,?,?,?,?,?,?)`),
  updPlayer: db.prepare(`UPDATE session_players SET name=?, hero=?, team=?, knowledge=?, correct=?, wrong=?, answered=?, total_time_ms=?, best_streak=?, coins=?, popped=?, gold=?, energy=?, race_detail=? WHERE id=?`),
  delPlayer: db.prepare(`DELETE FROM session_players WHERE id=?`),
  insAnswer: db.prepare(`INSERT INTO answers (session_id, player_id, q_index, question_id, round, answer, ratio, is_correct, points, speed_bonus, time_ms, needs_grading, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`),
  sessStatus: db.prepare(`UPDATE game_sessions SET status=?, started_at=COALESCE(started_at, ?), ended_at=?, boss_defeated=? WHERE id=?`),
  sessCase: db.prepare('UPDATE game_sessions SET case_info=? WHERE id=?'),
};

// thẻ dùng được (chỉ thẻ từ khóa đã duyệt)
function usableCards(questions) {
  const cards = []; const skipped = [];
  questions.forEach((q, i) => { if (q.type === 'keyword' && q.data && q.data.word) cards.push(i); else skipped.push({ index: i + 1, type: q.type, reason: 'Không phải thẻ từ khóa (hãy chuyển thành thẻ và duyệt trước)' }); });
  return { cards, skipped };
}
// thẻ có hợp với chế độ của lượt không: thẻ ghi rõ chế độ chỉ dùng cho chế độ đó
const fitsMode = (q, mode) => T.cardFits(q.data, mode) && (!q.data.mode || q.data.mode === mode);
// kế hoạch chế độ cho từng lượt + tình huống bất ngờ
function planRounds(questions, cardIdx, settings, seed) {
  const r = T.rng(seed);
  const rounds = clamp(settings.rounds || T.DEFAULTS.rounds, 1, T.MAX_ROUNDS);
  let modes = (Array.isArray(settings.modes) ? settings.modes : []).filter(m => T.MODES[m]);
  if (!modes.length) modes = ['taboo'];
  // chỉ giữ chế độ có thẻ phù hợp; không có thì dùng Cấm từ
  const avail = modes.filter(m => cardIdx.some(i => fitsMode(questions[i], m)));
  const list = avail.length ? avail : ['taboo'];
  const plan = Array.from({ length: rounds }, (_, i) => ({ mode: list[i % list.length], event: null }));
  if (settings.events && rounds >= 3) {
    const mid = [...Array(rounds).keys()].slice(1);
    const pick = () => mid.splice(Math.floor(r() * mid.length), 1)[0];
    const threeOk = cardIdx.some(i => fitsMode(questions[i], 'three') || !questions[i].data.mode);
    if (threeOk && !list.includes('three')) { const k = pick(); if (k != null) plan[k] = { mode: 'three', event: 'three' }; }
    else if (threeOk) { const k = mid.find(i => plan[i].mode !== 'three' && plan[i].mode !== 'image' && plan[i].mode !== 'code'); if (k != null) { mid.splice(mid.indexOf(k), 1); plan[k] = { mode: 'three', event: 'three' }; } }
    const k2 = pick(); if (k2 != null) plan[k2].event = plan[k2].event ? plan[k2].event + '+swap' : 'swap';
  }
  return plan;
}

class TabooRoom {
  constructor({ io, code, sessionId, teacherId, setTitle, questions, settings, solo = false }) {
    this.io = io; this.code = code; this.sessionId = sessionId; this.teacherId = teacherId; this.setTitle = setTitle; this.solo = solo;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.questions = questions;
    this.cardIdx = usableCards(questions).cards;
    this.seed = crypto.randomInt(1, 2 ** 31);
    this.rounds = clamp(this.settings.rounds || T.DEFAULTS.rounds, 1, T.MAX_ROUNDS);
    this.plan = planRounds(questions, this.cardIdx, this.settings, this.seed);
    this.used = new Map();   // qi → số lần đã dùng
    this.players = new Map(); this.byKey = new Map(); this.teams = [];
    this.phase = 'lobby'; this.phaseAt = now(); this.phaseUntil = 0; this.locked = false; this.paused = false; this.pausedAt = 0; this.pausedRemain = -1;
    this.createdAt = now(); this.lastActivity = now(); this.timer = null; this.timerFn = null; this.timerAt = 0;
    this.round = 0; this.turn = null; this.history = []; this.results = null; this.summary = null;
    this.leaderboardVisible = this.settings.showLeaderboard;
    this.clueSeq = 0; this.lastFunny = 0;
    this.slowTimer = setInterval(() => this.slowTick(), 500); this.slowTimer.unref?.();
  }
  get rid() { return `room:${this.code}`; }
  get hostRoom() { return `host:${this.code}`; }
  dbOn() { return !!this.sessionId; }
  clueSec() { return clamp(this.settings.clueSec || T.DEFAULTS.clueSec, 8, 120); }
  guessSec(mode) { return mode === 'rush' ? T.DEFAULTS.rushGuessSec : clamp(this.settings.guessSec || T.DEFAULTS.guessSec, 10, 180); }
  connectedPlayers() { return [...this.players.values()].filter(p => p.connected); }
  teamOf(p) { return p && p.team >= 0 ? this.teams[p.team] : null; }

  // ---------------- Người chơi ----------------
  newPlayer({ name, studentCode, look }) {
    const key = crypto.randomBytes(18).toString('base64url');
    let id;
    if (this.dbOn()) id = Number(stmt.insPlayer.run(this.sessionId, key, name, studentCode || '', JSON.stringify(look), -1, now()).lastInsertRowid);
    else id = this.players.size + 1;
    const p = {
      id, key, name, studentCode: studentCode || '', look, socketId: null, connected: false, leftAt: 0, joinedAt: now(), team: -1,
      knowledge: 0, express: 0, correct: 0, wrong: 0, guessTurns: 0, giverTurns: 0, helped: 0, helpedOf: 0, fouls: 0, clues: 0, clean: 0,
      totalTime: 0, streak: 0, bestStreak: 0, items: [], log: [], lastFeedback: null,
    };
    this.players.set(p.id, p); this.byKey.set(key, p);
    return p;
  }
  persist(p) {
    if (!this.dbOn()) return;
    stmt.updPlayer.run(p.name, JSON.stringify(p.look), p.team, r2(p.knowledge), p.correct, p.wrong, p.guessTurns, p.totalTime, p.bestStreak, r2(p.express), p.giverTurns, p.fouls, p.clues,
      JSON.stringify({ items: p.items, log: p.log, team: this.teamOf(p)?.name || '', helped: p.helped, helpedOf: p.helpedOf, clean: p.clean }).slice(0, 8000), p.id);
  }
  persistAll() { if (!this.dbOn()) return; db.exec('BEGIN'); try { for (const p of this.players.values()) this.persist(p); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); console.error(e); } }

  join(socket, { name, studentCode, look, key }) {
    this.lastActivity = now();
    let p = key ? this.byKey.get(key) : null;
    if (!p) {
      if (this.phase === 'ended') return { error: 'Trò chơi đã kết thúc.' };
      if (this.locked) return { error: 'Phòng đã khóa. Hãy nhờ giáo viên mở khóa.' };
      name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 40);
      if (!name) return { error: 'Vui lòng nhập tên hoặc biệt danh.' };
      if (T.hasBadWords(name)) return { error: 'Tên có từ ngữ không phù hợp, em đặt tên khác nhé.' };
      if (this.settings.requireStudentCode && !String(studentCode || '').trim()) return { error: 'Vui lòng nhập mã học sinh.' };
      if (this.players.size >= (this.solo ? 1 : 200)) return { error: 'Phòng đã đủ người chơi.' };
      p = this.newPlayer({ name, studentCode: String(studentCode || '').trim().slice(0, 30), look: sanitizeLook(look) });
      if (this.teams.length) this.addLate(p);
    }
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) { old.emit('kicked', { reason: 'Em vừa vào từ thiết bị khác.' }); old.leave(this.rid); old.data.playerId = null; }
    }
    p.socketId = socket.id; p.connected = true; p.leftAt = 0;
    socket.join(this.rid); socket.data.room = this.code; socket.data.playerId = p.id;
    this.fx({ type: 'join', id: p.id, name: p.name, avatar: p.look.avatar, team: p.team });
    this.pushState(); this.pushRoster(); this.sendTeam(this.teamOf(p));
    return { ok: true, key: p.key, playerId: p.id };
  }
  leave(socket) {
    const p = this.players.get(socket.data.playerId);
    if (p && p.socketId === socket.id) { p.connected = false; p.leftAt = now(); this.pushState(); this.sendTeam(this.teamOf(p)); this.maybeAdvance(); }
  }
  kick(id) {
    const p = this.players.get(id); if (!p) return;
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) { s.emit('kicked', { reason: 'Giáo viên đã mời em rời phòng (có thể do tên chưa phù hợp). Hãy tham gia lại.' }); s.leave(this.rid); s.data.playerId = null; }
    const tm = this.teamOf(p);
    if (tm) { tm.members = tm.members.filter(x => x !== id); const ts = this.turn && this.turn.teams[tm.id]; if (ts) { ts.guessers.delete(id); if (ts.giver === id) this.reassignGiver(tm, 'kick'); } }
    this.players.delete(id); this.byKey.delete(p.key);
    if (this.phase === 'lobby' && this.dbOn()) stmt.delPlayer.run(id);
    this.pushState(); this.pushRoster(); this.sendTeam(tm); this.maybeAdvance();
  }
  setLook(p, look) {
    if (!['lobby', 'intro'].includes(this.phase)) return { error: 'Chỉ đổi nhân vật khi đang ở phòng chờ.' };
    p.look = sanitizeLook(look); this.persist(p); this.pushState(); this.pushRoster(); this.sendSelf(p); this.sendTeam(this.teamOf(p));
    return { ok: true };
  }

  // ---------------- Chia đội ----------------
  formTeams() {
    const ps = [...this.players.values()].filter(p => p.connected || now() - p.leftAt < 20000);
    const r = T.rng(this.seed ^ 0x5a5a);
    const order = T.shuffled(ps, r);
    let sizes;
    if (this.solo) sizes = [order.length];
    else if (this.settings.teamCount > 0) { const k = clamp(Math.min(this.settings.teamCount, Math.floor(order.length / 2) || 1), 1, T.TEAMS.length); sizes = Array.from({ length: k }, (_, i) => Math.floor(order.length / k) + (i < order.length % k ? 1 : 0)); }
    else sizes = T.teamSizes(order.length, this.settings.teamSize);
    sizes = sizes.slice(0, T.TEAMS.length);
    this.teams = sizes.map((_, i) => ({ id: i, ...T.TEAMS[i], members: [], rot: 0, score: 0, correct: 0, chances: 0, cards: [], gave: new Set() }));
    let k = 0;
    sizes.forEach((n, ti) => { for (let j = 0; j < n && k < order.length; j++, k++) { order[k].team = ti; this.teams[ti].members.push(order[k].id); } });
    // ai không lọt vào (vượt quá số đội tối đa) → đội ít người nhất
    for (; k < order.length; k++) this.addLate(order[k], true);
    // người vắng mặt quá lâu cũng được xếp đội khi quay lại
    for (const p of this.players.values()) if (p.team < 0) this.addLate(p, true);
  }
  addLate(p, quiet) {
    if (!this.teams.length) return;
    const t = this.teams.slice().sort((a, b) => this.activeCount(a) - this.activeCount(b) || a.members.length - b.members.length)[0];
    p.team = t.id; t.members.push(p.id);
    const ts = this.turn && this.turn.teams[t.id];
    if (ts && ['clue', 'guess'].includes(this.phase) && ts.giver !== p.id) ts.guessers.add(p.id);
    if (!quiet) this.fx({ type: 'teamJoin', team: t.id, name: p.name, avatar: p.look.avatar });
  }
  activeCount(t) { return t.members.filter(id => { const p = this.players.get(id); return p && p.connected; }).length; }

  // ---------------- Hẹn giờ ----------------
  schedule(ms, fn) { clearTimeout(this.timer); this.timerFn = fn; this.timerAt = now() + ms; this.timer = setTimeout(() => { this.timer = null; if (!this.paused) fn(); }, ms); }
  unschedule() { clearTimeout(this.timer); this.timer = null; this.timerFn = null; this.timerAt = 0; }
  go(phase, ms, fn, extra) {
    this.phase = phase; this.phaseAt = now(); this.phaseUntil = ms ? now() + ms : 0; this.lastActivity = now();
    if (ms) this.schedule(ms, fn); else this.unschedule();
    this.broadcastPhase(extra); this.broadcastSelves(); this.pushState(true);
  }

  // ---------------- Điều khiển của giáo viên ----------------
  start() {
    if (this.phase !== 'lobby') return;
    if (!this.players.size) return { error: 'Chưa có học sinh nào tham gia.' };
    if (!this.solo && this.connectedPlayers().length < 2) return { error: 'Cần ít nhất 2 học sinh để chơi theo đội (một bạn gợi ý, một bạn đoán).' };
    if (!this.cardIdx.length) return { error: 'Bộ thẻ chưa có thẻ từ khóa nào đã duyệt.' };
    this.formTeams();
    if (this.dbOn()) stmt.sessStatus.run('running', now(), null, 0, this.sessionId);
    this.persistAll(); this.saveCase(); this.pushRoster();
    this.go('intro', (this.solo ? 6 : T.DEFAULTS.introSec) * 1000, () => this.startTurn(), { intro: { startAt: now() + 300, rounds: this.rounds, plan: this.plan.map(x => ({ mode: x.mode, event: x.event })), teams: this.teamsPublic() } });
    for (const t of this.teams) this.sendTeam(t);
  }
  pause() {
    if (this.paused || !['clue', 'guess', 'feedback'].includes(this.phase)) return;
    this.paused = true; this.pausedAt = now(); this.pausedRemain = this.timerAt ? Math.max(0, this.timerAt - now()) : -1; clearTimeout(this.timer);
    this.broadcastPhase(); this.pushState(true);
  }
  resume() {
    if (!this.paused) return;
    const dur = now() - this.pausedAt; this.paused = false;
    if (this.phaseUntil) this.phaseUntil += dur;
    if (this.turn) { this.turn.until += dur; }
    if (this.timerFn && this.pausedRemain >= 0) this.schedule(this.pausedRemain, this.timerFn);
    this.broadcastPhase(); this.broadcastSelves(); this.pushState(true);
  }
  setLock(v) { this.locked = !!v; this.pushState(true); }
  next() {
    if (this.paused) return { error: 'Trò chơi đang tạm dừng.' };
    if (now() - this.phaseAt < 800) return { error: 'Vừa chuyển bước, vui lòng bấm lại sau giây lát.' };
    if (['lobby', 'ended'].includes(this.phase)) return;
    if (this.phase === 'results') return this.finish();
    const fn = this.timerFn; this.unschedule(); if (fn) fn();
  }
  extend(sec) {
    if (!this.phaseUntil || !this.timerFn || this.paused || !['clue', 'guess'].includes(this.phase)) return;
    const ms = (+sec || 10) * 1000; this.phaseUntil += ms; if (this.turn) this.turn.until += ms;
    this.schedule(this.phaseUntil - now(), this.timerFn); this.broadcastPhase(); this.broadcastSelves();
  }
  end() {
    if (['lobby', 'results', 'ended'].includes(this.phase)) return;
    this.paused = false;
    if (this.phase === 'summary') return this.toResults();
    if (this.turn && !this.turn.closed) this.closeTurn(true);
    return this.startSummary();
  }
  finish() {
    this.unschedule(); this.phase = 'ended'; this.phaseUntil = 0; this.persistAll();
    if (this.dbOn()) stmt.sessStatus.run('ended', now(), now(), this.results && this.results.rate >= 70 ? 1 : 0, this.sessionId);
    this.broadcastPhase(); this.pushState(true);
  }
  destroy() { clearInterval(this.slowTimer); clearTimeout(this.timer); }

  // ---------------- Lượt chơi ----------------
  pickCard(team, mode, taken) {
    const qs = this.questions;
    const score = (i) => (this.used.get(i) || 0) * 10 + (team.cards.includes(i) ? 100 : 0) + (taken.has(i) ? 1000 : 0) + (qs[i].data.mode === mode ? -3 : 0);
    let cands = this.cardIdx.filter(i => fitsMode(qs[i], mode));
    let m = mode;
    if (!cands.length) { m = 'taboo'; cands = this.cardIdx.filter(i => fitsMode(qs[i], 'taboo')); }
    if (!cands.length) cands = this.cardIdx.slice();
    const r = T.rng(T.hashSeed(this.seed, this.round, team.id));
    const best = Math.min(...cands.map(score));
    const pool = cands.filter(i => score(i) === best);
    const qi = pool[Math.floor(r() * pool.length)];
    return { qi, mode: fitsMode(qs[qi], m) ? m : (fitsMode(qs[qi], 'taboo') ? 'taboo' : m) };
  }
  chooseGiver(team, swap) {
    const live = team.members.filter(id => { const p = this.players.get(id); return p && p.connected; });
    const pool = live.length ? live : team.members.slice();
    if (!pool.length) return null;
    // ưu tiên bạn chưa từng gợi ý; đổi vai bất ngờ thì chọn ngẫu nhiên trong số đó
    const fresh = pool.filter(id => !team.gave.has(id));
    const list = fresh.length ? fresh : pool;
    if (swap) { const r = T.rng(T.hashSeed(this.seed, 'swap', this.round, team.id)); return list[Math.floor(r() * list.length)]; }
    for (let k = 0; k < team.members.length; k++) { const id = team.members[(team.rot + k) % team.members.length]; if (list.includes(id)) { team.rot = (team.rot + k + 1) % team.members.length; return id; } }
    return list[0];
  }
  startTurn() {
    if (this.round >= this.rounds) return this.startSummary();
    this.round++;
    const plan = this.plan[this.round - 1] || { mode: 'taboo', event: null };
    const swap = !!(plan.event && plan.event.includes('swap'));
    const taken = new Set(); const teams = {};
    for (const t of this.teams) {
      if (!t.members.length) continue;
      const { qi, mode } = this.pickCard(t, plan.mode, taken); taken.add(qi); this.used.set(qi, (this.used.get(qi) || 0) + 1); t.cards.push(qi);
      const giver = this.solo ? null : this.chooseGiver(t, swap);
      if (giver != null) t.gave.add(giver);
      const guessers = new Set(t.members.filter(id => id !== giver));
      teams[t.id] = { team: t.id, qi, mode, giver, guessers, clues: [], rejects: 0, fouls: 0, lastFoul: null, guesses: new Map(), sawCard: new Set(giver != null ? [giver] : []), firstClueAt: 0 };
      if (giver != null) { const p = this.players.get(giver); p.giverTurns++; }
    }
    const t = now(); const ms = (this.solo ? 4 : this.clueSec()) * 1000;
    this.turn = { round: this.round, mode: plan.mode, event: plan.event, swap, start: t, until: t + ms, closed: false, teams, guessStart: 0 };
    if (this.solo) for (const ts of Object.values(teams)) this.soloClue(ts, 0);
    const lines = T.MC_LINES[plan.mode] || T.MC_LINES.taboo;
    this.go('clue', ms + 300, () => this.startGuess(), { clue: { round: this.round, mode: plan.mode, event: plan.event, lead: lines[this.round % lines.length] } });
    if (plan.event && plan.event.includes('three')) this.fx({ type: 'event', key: 'three', line: T.EVENTS.three.line });
    if (swap) setTimeout(() => this.fx({ type: 'event', key: 'swap', line: T.EVENTS.swap.line }), plan.event.includes('three') ? 2600 : 200);
    for (const tm of this.teams) this.sendTeam(tm);
  }
  startGuess() {
    const tn = this.turn; if (!tn || tn.closed) return;
    const ms = this.guessSec(tn.mode) * 1000; const t = now();
    tn.guessStart = t; tn.until = t + ms;
    this.go('guess', ms + GRACE_MS, () => this.closeTurn(), { guess: { round: tn.round, mode: tn.mode, until: tn.until } });
    if (this.solo) { tn.soloAt = [t + ms * 0.35, t + ms * 0.65]; tn.soloDone = [false, false]; }
  }
  // gợi ý tự động khi tự học: gợi ý mẫu → giải thích đã che từ khóa → số chữ và chữ cái đầu
  soloClue(ts, k) {
    const d = this.questions[ts.qi].data;
    let text = '';
    if (k === 0) text = d.hint || T.maskKeyword(d.explanation, d).split(/(?<=[.!?])\s/)[0] || 'Hãy nhớ lại bài học nhé!';
    else if (k === 1) text = T.maskKeyword(d.explanation, d) || d.hint || '';
    else { const w = d.word.trim(); text = `Từ khóa gồm ${T.tokens(w).length} tiếng, bắt đầu bằng chữ “${w[0].toUpperCase()}”.`; }
    if (!text || ts.clues.some(c => c.text === text)) return;
    ts.clues.push({ id: ++this.clueSeq, text: text.slice(0, 300), at: now(), hidden: false, auto: true });
  }
  // người gợi ý gửi lời gợi ý: kiểm tra từ cấm, số từ, ngôn từ
  clue(p, { round, text } = {}) {
    const tn = this.turn; const tm = this.teamOf(p);
    if (!tn || tn.closed || !['clue', 'guess'].includes(this.phase) || this.paused) return { error: 'Chưa đến lúc gợi ý.' };
    if (round !== tn.round) return { error: 'Lượt chơi đã thay đổi.' };
    const ts = tm && tn.teams[tm.id];
    if (!ts || ts.giver !== p.id) return { error: 'Lượt này em không phải người gợi ý.' };
    text = String(text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, T.DEFAULTS.clueMax);
    if (!text) return { error: 'Em hãy nhập lời gợi ý.' };
    if (ts.clues.filter(c => !c.auto).length >= T.DEFAULTS.maxClues) return { error: `Mỗi lượt tối đa ${T.DEFAULTS.maxClues} lời gợi ý.` };
    if (T.hasBadWords(text)) { ts.rejects++; return { ok: false, reason: 'bad', message: 'Lời gợi ý có từ ngữ chưa phù hợp. Em diễn đạt lại lịch sự hơn nhé!' }; }
    const d = this.questions[ts.qi].data;
    const hits = T.findBanned(text, T.bannedList(d));
    if (hits.length) {
      ts.fouls++; ts.rejects++; p.fouls++; ts.lastFoul = now();
      this.fx({ type: 'whistle', team: tm.id, name: p.name, avatar: p.look.avatar });
      this.toTeam(tm, 'teamFx', { type: 'whistle', name: p.name }, p.id);
      this.sendTeam(tm); this.pushState();
      return { ok: false, reason: 'banned', hits, message: `Còi! Em vừa dùng từ cấm: ${hits.map(h => `“${h}”`).join(', ')}. Hãy diễn đạt lại.` };
    }
    if (tn.mode === 'three' && T.wordCount(text) > 3) { ts.rejects++; return { ok: false, reason: 'three', message: `Chế độ Ba từ duy nhất: mỗi gợi ý tối đa 3 từ (em đang dùng ${T.wordCount(text)} từ).` }; }
    if (tn.mode === 'code' && d.code) {
      const ct = T.tokens(d.code); const tt = T.tokens(text);
      const tri = new Set(); for (let i = 0; i + 2 < ct.length; i++) tri.add(ct.slice(i, i + 3).join(' '));
      const joined = ` ${tt.join(' ')} `;
      const lines = d.code.split('\n').map(l => T.tokens(l).join(' ')).filter(l => l.includes(' ') && l.length >= 3);
      const copied = lines.some(l => joined.includes(` ${l} `));
      for (let i = 0; !copied && i + 2 < tt.length; i++) if (tri.has(tt.slice(i, i + 3).join(' '))) { ts.rejects++; return { ok: false, reason: 'code', message: 'Đừng chép lại đoạn mã! Hãy mô tả đoạn mã LÀM GÌ.' }; }
      if (copied) { ts.rejects++; return { ok: false, reason: 'code', message: 'Đừng chép lại đoạn mã! Hãy mô tả đoạn mã LÀM GÌ.' }; }
    }
    const c = { id: ++this.clueSeq, text, at: now(), hidden: false };
    ts.clues.push(c); p.clues++; if (!ts.firstClueAt) ts.firstClueAt = c.at;
    this.lastActivity = now();
    this.fx({ type: 'clue', team: tm.id, n: ts.clues.length });
    this.toTeam(tm, 'teamFx', { type: 'clue' }, p.id);
    this.sendTeam(tm); this.pushState(); this.maybeAdvance();
    return { ok: true, left: T.DEFAULTS.maxClues - ts.clues.length };
  }
  // giáo viên ẩn một lời gợi ý chưa phù hợp
  hideClue(id) {
    const tn = this.turn; if (!tn) return;
    for (const ts of Object.values(tn.teams)) {
      const c = ts.clues.find(x => x.id === +id);
      if (c) { c.hidden = true; const tm = this.teams[ts.team]; const g = this.players.get(ts.giver); this.toPlayer(g, 'notice', { text: 'Thầy cô đã ẩn một lời gợi ý chưa phù hợp. Em gợi ý lại nhé!' }); this.sendTeam(tm); this.pushState(true); return { ok: true }; }
    }
    return { error: 'Không tìm thấy lời gợi ý.' };
  }
  // người đoán gửi đáp án
  guess(p, { round, text } = {}) {
    const tn = this.turn; const tm = this.teamOf(p);
    if (!tn || tn.closed || this.phase !== 'guess' || this.paused) return { error: 'Chưa đến lúc đoán từ khóa.' };
    if (round !== tn.round) return { error: 'Lượt chơi đã thay đổi.' };
    const ts = tm && tn.teams[tm.id];
    if (!ts) return { error: 'Em chưa có đội.' };
    if (ts.giver === p.id || ts.sawCard.has(p.id)) return { error: 'Em đang là người gợi ý, hãy giúp đồng đội đoán nhé!' };
    if (!ts.guessers.has(p.id)) ts.guessers.add(p.id);
    if (!ts.clues.some(c => !c.hidden)) return { error: 'Chờ người gợi ý gửi lời gợi ý đầu tiên nhé.' };
    const t = now(); if (t > tn.until + GRACE_MS) return { error: 'Đã hết thời gian.' };
    let g = ts.guesses.get(p.id);
    if (!g) { g = { tries: [], ok: false, points: 0, at: 0, close: 0 }; ts.guesses.set(p.id, g); }
    if (g.ok) return { error: 'Em đã đoán đúng rồi!' };
    if (g.tries.length >= T.DEFAULTS.maxGuesses) return { error: 'Em đã dùng hết lượt đoán.' };
    text = String(text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!text) return { error: 'Em hãy nhập đáp án.' };
    if (T.hasBadWords(text)) return { ok: false, reason: 'bad', message: 'Đáp án có từ ngữ chưa phù hợp.' };
    const q = this.questions[ts.qi]; const m = T.matchGuess(text, q.data);
    if (m === 'close' && g.close < 2) { g.close++; return { ok: false, close: true, message: 'Gần đúng rồi! Em chỉ cần ghi đúng từ khóa, gọn hơn.' , left: T.DEFAULTS.maxGuesses - g.tries.length }; }
    g.tries.push(text);
    const ok = m === 'exact' || m === 'typo';
    if (ok) {
      const k = g.tries.length - 1; let pts = q.points * (T.ATTEMPT_FACTOR[k] || 0.4); let speed = 0;
      if (this.settings.speedBonus) speed = T.speedBonus(q.points, (tn.until - t) / (tn.until - tn.guessStart));
      g.ok = true; g.points = Math.round(pts + speed); g.at = t;
      p.knowledge += pts + speed; p.correct++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); p.totalTime += t - tn.guessStart;
      const it = T.ITEM_ORDER.find(x => !p.items.includes(x)); if (it) { p.items.push(it); g.item = it; }
      tm.score += pts + speed;
      this.fx({ type: 'correct', team: tm.id, id: p.id, name: p.name, avatar: p.look.avatar, tries: g.tries.length });
      this.toTeam(tm, 'teamFx', { type: 'correct', name: p.name });
    } else {
      p.wrong++;
      // câu trả lời thú vị: MC đổi biểu cảm (ẩn danh, đã lọc ngôn từ, không hiện tên)
      if (text.length >= 3 && t - this.lastFunny > 5000 && !this.solo) { this.lastFunny = t; this.fx({ type: 'funny', text: text.slice(0, 40), team: tm.id }); }
      if (g.tries.length >= T.DEFAULTS.maxGuesses) p.streak = 0;
    }
    this.lastActivity = t;
    this.sendTeam(tm); this.pushState(); this.maybeAdvance();
    return { ok, close: false, points: ok ? g.points : 0, item: g.item || null, left: T.DEFAULTS.maxGuesses - g.tries.length, message: ok ? 'Chính xác!' : (g.tries.length >= T.DEFAULTS.maxGuesses ? 'Chưa đúng. Em đã dùng hết lượt đoán, chờ công bố từ khóa nhé.' : 'Chưa đúng, thử lại nào!') };
  }
  guesserDone(ts, id) { const g = ts.guesses.get(id); return g && (g.ok || g.tries.length >= T.DEFAULTS.maxGuesses); }
  maybeAdvance() {
    const tn = this.turn; if (!tn || tn.closed || this.paused) return;
    const live = (id) => { const p = this.players.get(id); return p && p.connected; };
    const list = Object.values(tn.teams);
    if (this.phase === 'clue') {
      const waiting = list.filter(ts => ts.giver != null && live(ts.giver) && !ts.clues.length && [...ts.guessers].some(live));
      if (!waiting.length && list.some(ts => ts.clues.length) && this.timerAt - now() > 1800) this.schedule(1200, () => this.startGuess());
    } else if (this.phase === 'guess') {
      const open = list.some(ts => [...ts.guessers].some(id => live(id) && !this.guesserDone(ts, id)));
      if (!open && this.timerAt - now() > 2500) this.schedule(1800, () => this.closeTurn());
    }
  }
  reassignGiver(tm, why) {
    const tn = this.turn; const ts = tn && tn.teams[tm.id]; if (!ts || tn.closed) return;
    const cands = tm.members.filter(id => { const p = this.players.get(id); return p && p.connected && id !== ts.giver && !ts.guesses.get(id)?.tries.length; });
    if (!cands.length) return;
    const fresh = cands.filter(id => !tm.gave.has(id)); const id = (fresh.length ? fresh : cands)[0];
    const old = this.players.get(ts.giver);
    ts.guessers.delete(id); ts.giver = id; ts.sawCard.add(id); tm.gave.add(id);
    const p = this.players.get(id); p.giverTurns++;
    if (old && why !== 'kick') { /* người cũ đã thấy thẻ nên không đoán trong lượt này */ }
    this.fx({ type: 'event', key: 'swap', team: tm.id, line: `Đội ${tm.name}: ${p.name} thay vai người gợi ý!` });
    this.toTeam(tm, 'teamFx', { type: 'swap', name: p.name });
    this.sendTeam(tm); this.pushState();
  }
  closeTurn(silent) {
    const tn = this.turn; if (!tn || tn.closed) return;
    tn.closed = true; this.unschedule();
    const rows = [];
    for (const ts of Object.values(tn.teams)) {
      const tm = this.teams[ts.team]; const q = this.questions[ts.qi]; const d = q.data;
      const guessers = [...ts.guessers].filter(id => this.players.has(id) && !ts.sawCard.has(id));
      const ok = guessers.filter(id => ts.guesses.get(id)?.ok);
      tm.correct += ok.length; tm.chances += guessers.length;
      for (const id of guessers) { const p = this.players.get(id); p.guessTurns++; const g = ts.guesses.get(id);
        if (g && g.tries.length && this.dbOn()) { try { stmt.insAnswer.run(this.sessionId, p.id, ts.qi, q.id || null, `l${tn.round}`, g.tries.join(' / ').slice(0, 400), g.ok ? 1 : 0, g.ok ? 1 : 0, g.points, 0, g.ok ? g.at - tn.guessStart : this.guessSec(tn.mode) * 1000, 0, now()); } catch (e) { console.error(e); } } if (!g || !g.ok) { p.streak = 0; p.totalTime += this.guessSec(tn.mode) * 1000; } p.log.push({ r: tn.round, role: 'g', q: ts.qi, ok: g && g.ok ? 1 : 0, t: g ? g.tries.length : 0 }); }
      // điểm diễn đạt của người gợi ý: theo tỉ lệ đồng đội đoán đúng (không trừ điểm khi chạm từ cấm)
      const ratio = guessers.length ? ok.length / guessers.length : 0;
      const giver = this.players.get(ts.giver);
      if (giver) {
        const pts = Math.round(q.points * ratio);
        giver.express += pts; giver.helped += ok.length; giver.helpedOf += guessers.length; if (ok.length && !ts.fouls) giver.clean++;
        tm.score += pts;
        giver.log.push({ r: tn.round, role: 'c', q: ts.qi, ok: ok.length, of: guessers.length, f: ts.fouls });
        if (this.dbOn()) { try { stmt.insAnswer.run(this.sessionId, giver.id, ts.qi, q.id || null, `g${tn.round}`, JSON.stringify(ts.clues.map(c => c.text)).slice(0, 4000), r2(ratio), ratio >= 0.5 ? 1 : 0, pts, 0, ts.firstClueAt ? ts.firstClueAt - tn.start : 0, 0, now()); } catch (e) { console.error(e); } }
      }
      rows.push({ team: tm.id, teamName: tm.name, color: tm.color, icon: tm.icon, qi: ts.qi, mode: ts.mode, word: d.word, alts: d.alts, explanation: d.explanation, media: d.media && d.media.type === 'image' ? d.media : null, code: d.code || '',
        giver: giver ? { id: giver.id, name: giver.name, avatar: giver.look.avatar } : null, clues: ts.clues.filter(c => !c.hidden).map(c => c.text), fouls: ts.fouls,
        correct: ok.length, total: guessers.length, solvers: ok.map(id => this.players.get(id).name).slice(0, 8) });
    }
    const summary = { round: tn.round, mode: tn.mode, event: tn.event, rows };
    this.history.push(summary);
    for (const p of this.players.values()) {
      const tm = this.teamOf(p); const ts = tm && tn.teams[tm.id]; if (!ts) { p.lastFeedback = null; continue; }
      const row = rows.find(r => r.team === tm.id); const g = ts.guesses.get(p.id);
      p.lastFeedback = { round: tn.round, role: ts.giver === p.id ? 'giver' : 'guesser', ...row, mine: g ? { ok: g.ok, tries: g.tries, points: g.points, item: g.item || null } : null, knowledge: Math.round(p.knowledge), express: Math.round(p.express) };
      this.toPlayer(p, 'feedback', p.lastFeedback);
    }
    this.persistAll(); this.saveCase();
    if (silent) return;
    this.go('feedback', (this.solo ? 8 : T.DEFAULTS.feedbackSec) * 1000, () => this.startTurn(), { feedback: summary });
  }

  // ---------------- Tổng kết & kết quả ----------------
  classRate() { const c = this.teams.reduce((s, t) => s + t.correct, 0); const n = this.teams.reduce((s, t) => s + t.chances, 0); return n ? c / n : 0; }
  cardStats() {
    const map = new Map();
    for (const h of this.history) for (const r of h.rows) {
      const s = map.get(r.qi) || { qi: r.qi, word: r.word, explanation: r.explanation, mode: r.mode, correct: 0, total: 0, teams: [], media: r.media, code: r.code };
      s.correct += r.correct; s.total += r.total; s.teams.push(r.teamName); map.set(r.qi, s);
    }
    return [...map.values()].map(s => ({ ...s, rate: s.total ? Math.round(s.correct / s.total * 100) : 0 }));
  }
  startSummary() {
    this.unschedule();
    const cards = this.cardStats();
    const missed = cards.filter(c => c.rate < 50).sort((a, b) => a.rate - b.rate);
    this.summary = { cards: cards.sort((a, b) => a.rate - b.rate), missed: missed.map(c => c.qi), rate: Math.round(this.classRate() * 100), classTitle: T.classTitle(this.classRate()), startAt: now() + 300, className: this.settings.className || '', title: this.setTitle };
    this.saveCase();
    this.go('summary', (this.solo ? 15 : T.DEFAULTS.summarySec) * 1000, () => this.toResults(), { summary: this.summary });
  }
  toResults() {
    this.unschedule();
    if (!this.summary) { const c = this.cardStats(); this.summary = { cards: c, missed: c.filter(x => x.rate < 50).map(x => x.qi), rate: Math.round(this.classRate() * 100), classTitle: T.classTitle(this.classRate()), startAt: now(), className: this.settings.className || '', title: this.setTitle }; }
    this.results = this.buildResults();
    this.persistAll(); this.saveCase();
    for (const p of this.players.values()) { this.toPlayer(p, 'final', this.personalFinal(p)); if (this.solo && this.onSoloDone) this.onSoloDone(p); }
    this.go('results', (this.solo ? 90 : T.DEFAULTS.resultsSec) * 1000, () => this.finish(), { results: this.results });
  }
  teamRate(t) { return t.chances ? t.correct / t.chances : 0; }
  teamCard(t) { return { id: t.id, name: t.name, color: t.color, icon: t.icon, score: Math.round(t.score), correct: t.correct, chances: t.chances, rate: Math.round(this.teamRate(t) * 100), members: t.members.map(id => this.players.get(id)).filter(Boolean).map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color })) }; }
  card(p) { const t = this.teamOf(p); return { id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, team: t ? t.name : '', teamColor: t ? t.color : '#888', knowledge: Math.round(p.knowledge), express: Math.round(p.express), total: Math.round(p.knowledge + p.express), correct: p.correct, guessTurns: p.guessTurns, giverTurns: p.giverTurns, helped: p.helped, helpedOf: p.helpedOf, fouls: p.fouls }; }
  awardTitles() {
    const ps = [...this.players.values()];
    const rules = [
      ['speaker', p => p.express * 10 + p.clean - p.fouls * 0.01, p => p.helped > 0],
      ['thinker', p => p.correct * 1000 - p.wrong * 10 - p.totalTime / 1e5, p => p.correct > 0],
      ['expert', p => p.knowledge + p.express, p => p.knowledge + p.express > 0],
    ];
    const used = new Set(); const out = [];
    for (const [key, score, ok] of rules) {
      const cands = ps.filter(ok).sort((a, b) => score(b) - score(a));
      const pick = cands.find(p => !used.has(p.id)) || cands[0];
      if (!pick) continue; used.add(pick.id);
      out.push({ key, name: T.TITLES[key].name, desc: T.TITLES[key].desc, player: this.card(pick) });
    }
    const bestTeam = this.teams.filter(t => t.chances > 0).sort((a, b) => this.teamRate(b) - this.teamRate(a) || b.score - a.score)[0];
    if (bestTeam) out.push({ key: 'team', name: T.TITLES.team.name, desc: T.TITLES.team.desc, team: this.teamCard(bestTeam) });
    return out;
  }
  buildResults() {
    const ps = [...this.players.values()];
    const ranked = ps.slice().sort((a, b) => (b.knowledge + b.express) - (a.knowledge + a.express) || b.correct - a.correct).filter(p => p.knowledge + p.express > 0);
    const teams = this.teams.map(t => this.teamCard(t)).sort((a, b) => b.score - a.score || b.rate - a.rate);
    return { titles: this.awardTitles(), teams, top: ranked.slice(0, 3).map(p => this.card(p)), board: ranked.slice(0, 10).map(p => this.card(p)),
      rate: this.summary ? this.summary.rate : Math.round(this.classRate() * 100), classTitle: this.summary ? this.summary.classTitle : T.classTitle(this.classRate()),
      missed: (this.summary?.cards || []).filter(c => c.rate < 50).map(c => ({ word: c.word, explanation: c.explanation, rate: c.rate })).slice(0, 8),
      players: ps.length, rounds: this.history.length, className: this.settings.className || '' };
  }
  personalFinal(p) {
    const r = this.results || this.buildResults();
    const rank = [...this.players.values()].sort((a, b) => (b.knowledge + b.express) - (a.knowledge + a.express)).findIndex(x => x.id === p.id) + 1;
    const t = this.teamOf(p); const tr = t ? r.teams.findIndex(x => x.id === t.id) + 1 : 0;
    return { ...this.card(p), rank, players: this.players.size, teamRank: tr, teams: this.teams.length, teamInfo: t ? this.teamCard(t) : null,
      titles: r.titles.filter(x => (x.player && x.player.id === p.id) || (x.team && t && x.team.id === t.id)).map(x => x.name), classTitle: r.classTitle, classRate: r.rate, log: p.log,
      words: this.history.map(h => { const row = h.rows.find(x => t && x.team === t.id); return row ? { round: h.round, word: row.word, explanation: row.explanation, correct: row.correct, total: row.total } : null; }).filter(Boolean) };
  }
  saveCase() {
    if (!this.dbOn()) return;
    stmt.sessCase.run(JSON.stringify({ history: this.history.map(h => ({ round: h.round, mode: h.mode, event: h.event, rows: h.rows.map(r => ({ team: r.teamName, qi: r.qi, word: r.word, mode: r.mode, giver: r.giver ? r.giver.name : '', clues: r.clues, fouls: r.fouls, correct: r.correct, total: r.total })) })),
      plan: this.plan, teams: this.teams.map(t => ({ name: t.name, color: t.color, score: Math.round(t.score), correct: t.correct, chances: t.chances, members: t.members.map(id => this.players.get(id)?.name).filter(Boolean) })),
      summary: this.summary ? { rate: this.summary.rate, classTitle: this.summary.classTitle } : null,
      titles: this.results ? this.results.titles.map(t => ({ key: t.key, name: t.name, player: t.player ? t.player.name : '', team: t.team ? t.team.name : '' })) : null,
      cards: this.cardStats().map(c => ({ qi: c.qi, word: c.word, rate: c.rate, correct: c.correct, total: c.total })), seed: this.seed, className: this.settings.className || '' }), this.sessionId);
  }

  slowTick() {
    const tn = this.turn;
    if (tn && !tn.closed && !this.paused) {
      // người gợi ý mất kết nối quá 6 giây khi chưa gợi ý → đồng đội khác thay vai
      if (!this.solo && ['clue', 'guess'].includes(this.phase)) {
        for (const ts of Object.values(tn.teams)) {
          const g = this.players.get(ts.giver);
          if (g && !g.connected && g.leftAt && now() - g.leftAt > 6000 && !ts.clues.length) this.reassignGiver(this.teams[ts.team], 'absent');
        }
      }
      if (this.solo && this.phase === 'guess' && tn.soloAt) tn.soloAt.forEach((at, i) => { if (!tn.soloDone[i] && now() >= at) { tn.soloDone[i] = true; for (const ts of Object.values(tn.teams)) { this.soloClue(ts, i + 1); this.sendTeam(this.teams[ts.team]); } } });
    }
    if (this._stateDirty) this.pushState(true);
  }

  // ---------------- Gửi dữ liệu ----------------
  toPlayer(p, ev, data) { if (p && p.socketId) this.io.to(p.socketId).emit(ev, data); }
  toTeam(tm, ev, data, except) { if (!tm) return; for (const id of tm.members) if (id !== except) this.toPlayer(this.players.get(id), ev, data); }
  fx(ev) { this.io.to(this.hostRoom).emit('fx', ev); }
  leaderboard(limit = 10) { return [...this.players.values()].sort((a, b) => (b.knowledge + b.express) - (a.knowledge + a.express)).slice(0, limit).map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, avatar: p.look.avatar, total: Math.round(p.knowledge + p.express), team: this.teamOf(p)?.name || '' })); }
  teamsPublic() { return this.teams.map(t => this.teamCard(t)); }
  // góc nhìn lượt chơi của một học sinh: người gợi ý thấy thẻ; người đoán KHÔNG bao giờ nhận từ khóa
  turnView(p) {
    const tn = this.turn; const tm = this.teamOf(p);
    if (!tn || !tm || !['clue', 'guess'].includes(this.phase)) return null;
    const ts = tn.teams[tm.id]; if (!ts) return { round: tn.round, waiting: true };
    const q = this.questions[ts.qi]; const d = q.data;
    const giver = this.players.get(ts.giver);
    const mates = tm.members.map(id => this.players.get(id)).filter(Boolean).map(m => { const g = ts.guesses.get(m.id); return { id: m.id, name: m.name, avatar: m.look.avatar, color: m.look.color, connected: m.connected, giver: m.id === ts.giver, ok: !!(g && g.ok), tries: g ? g.tries.length : 0, done: this.guesserDone(ts, m.id) }; });
    const base = { round: tn.round, total: this.rounds, mode: ts.mode, event: tn.event, until: tn.until, phase: this.phase, giver: giver ? { id: giver.id, name: giver.name, avatar: giver.look.avatar } : null, mates, fouls: ts.fouls, lastFoul: ts.lastFoul, maxClues: T.DEFAULTS.maxClues, maxGuesses: T.DEFAULTS.maxGuesses, solo: this.solo };
    const clues = ts.clues.filter(c => !c.hidden).map(c => ({ id: c.id, text: c.text, auto: !!c.auto }));
    if (ts.giver === p.id || ts.sawCard.has(p.id)) {
      return { ...base, role: 'giver', card: { word: d.word, banned: d.banned, mode: ts.mode, media: ts.mode === 'image' ? d.media : null, code: ts.mode === 'code' ? d.code : '', explanation: '' }, clues, sent: ts.clues.filter(c => !c.auto).length };
    }
    const g = ts.guesses.get(p.id);
    // tự học: hình ảnh / đoạn mã chính là gợi ý
    const extra = this.solo ? { media: ts.mode === 'image' ? d.media : null, code: ts.mode === 'code' ? d.code : '', letters: T.tokens(d.word).map(w => w.length) } : {};
    return { ...base, role: 'guesser', clues, mine: g ? { tries: g.tries, ok: g.ok, points: g.points, item: g.item || null } : { tries: [], ok: false }, ...extra };
  }
  phasePayload(extra = {}) {
    const base = {
      phase: this.phase, name: T.PHASES[this.phase] || '', round: this.round, total: this.rounds,
      until: this.phaseUntil, serverNow: now(), paused: this.paused, solo: this.solo, title: this.setTitle, className: this.settings.className || '',
      mode: this.turn && !this.turn.closed ? this.turn.mode : (this.plan[this.round - 1]?.mode || ''), event: this.turn ? this.turn.event : null,
      leaderboard: this.leaderboardVisible ? this.leaderboard(5) : null, teams: this.teams.length ? this.teamsPublic() : null,
    };
    if (this.phase === 'feedback' && this.history.length) base.feedback = this.history[this.history.length - 1];
    if (this.phase === 'summary' && this.summary) base.summary = this.summary;
    if (this.phase === 'results' || this.phase === 'ended') { base.results = this.results; base.summary = this.summary; }
    return { ...base, ...extra };
  }
  broadcastPhase(extra = {}) {
    const pl = this.phasePayload(extra);
    this.io.to(this.rid).emit('phase', pl);
    this.io.to(this.hostRoom).emit('phase', { ...pl, host: this.hostTurn() });
  }
  selfPayload(p) {
    const t = this.teamOf(p);
    return { id: p.id, name: p.name, look: p.look, team: t ? { id: t.id, name: t.name, color: t.color, icon: t.icon, score: Math.round(t.score) } : null,
      knowledge: Math.round(p.knowledge), express: Math.round(p.express), correct: p.correct, guessTurns: p.guessTurns, giverTurns: p.giverTurns, helped: p.helped, streak: p.streak, items: p.items, serverNow: now(), tv: this.turnView(p) };
  }
  sendSelf(p) { if (p.socketId) this.io.to(p.socketId).emit('self', this.selfPayload(p)); }
  sendTeam(tm) {
    if (!tm) return;
    if (!this._teamDirty) this._teamDirty = new Set();
    this._teamDirty.add(tm.id);
    if (this._teamTimer) return;
    this._teamTimer = setTimeout(() => { this._teamTimer = null; const ids = this._teamDirty; this._teamDirty = new Set(); for (const id of ids) { const t = this.teams[id]; if (t) for (const m of t.members) { const p = this.players.get(m); if (p) this.sendSelf(p); } } }, 60);
  }
  broadcastSelves() { for (const p of this.players.values()) this.sendSelf(p); }
  rosterPayload() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected, team: p.team })); }
  pushRoster() {
    if (this._rosterTimer) return; this._rosterTimer = setTimeout(() => { this._rosterTimer = null; this.io.to(this.hostRoom).emit('roster', this.rosterPayload()); }, 400);
  }
  // màn trình chiếu: tiến độ và lời gợi ý của từng đội; KHÔNG có từ khóa khi lượt chưa kết thúc
  hostTurn() {
    const tn = this.turn; if (!tn) return null;
    return { round: tn.round, mode: tn.mode, event: tn.event, until: tn.until, closed: tn.closed,
      teams: Object.values(tn.teams).map(ts => { const tm = this.teams[ts.team]; const g = this.players.get(ts.giver);
        const gs = [...ts.guessers].filter(id => this.players.has(id) && !ts.sawCard.has(id));
        return { team: tm.id, name: tm.name, color: tm.color, icon: tm.icon, mode: ts.mode, giver: g ? { id: g.id, name: g.name, avatar: g.look.avatar, color: g.look.color, connected: g.connected } : null,
          clues: ts.clues.map(c => ({ id: c.id, text: c.text, hidden: c.hidden, auto: !!c.auto })), fouls: ts.fouls, correct: gs.filter(id => ts.guesses.get(id)?.ok).length, total: gs.length,
          done: gs.filter(id => this.guesserDone(ts, id)).length, score: Math.round(tm.score) }; }) };
  }
  hostState() {
    const players = [...this.players.values()].map(p => ({ id: p.id, name: p.name, avatar: p.look.avatar, color: p.look.color, items: p.items, connected: p.connected, team: p.team, knowledge: Math.round(p.knowledge), express: Math.round(p.express), correct: p.correct, fouls: p.fouls }));
    return {
      code: this.code, sessionId: this.sessionId, setTitle: this.setTitle, settings: this.settings, phase: this.phase, paused: this.paused, locked: this.locked,
      round: this.round, total: this.rounds, players, connectedCount: this.connectedPlayers().length, cardCount: this.cardIdx.length, plan: this.plan,
      teams: this.teamsPublic(), preview: this.teams.length ? null : T.teamSizes(this.connectedPlayers().length, this.settings.teamSize),
      leaderboard: this.leaderboard(10), leaderboardVisible: this.leaderboardVisible,
      history: this.history.map(h => ({ round: h.round, mode: h.mode, rows: h.rows.map(r => ({ team: r.teamName, word: r.word, correct: r.correct, total: r.total, fouls: r.fouls })) })),
      estimateSec: T.estimateSec(this.rounds, this.clueSec(), this.guessSec()), turn_: this.hostTurn(),
    };
  }
  pushState(immediate) {
    if (!immediate) { this._stateDirty = true; return; }
    this._stateDirty = false; this.io.to(this.hostRoom).emit('state', this.hostState());
  }
}

module.exports = { TabooRoom, usableCards, planRounds, fitsMode };

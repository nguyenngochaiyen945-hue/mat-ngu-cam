// Kiểm thử tải: 1 giáo viên + N học sinh mô phỏng chơi trọn Mật Ngữ Cấm qua HTTP và Socket.IO thật.
// Học sinh mô phỏng được chia đội tự động; người gợi ý thử một gợi ý chứa từ cấm (phải bị còi), rồi gửi gợi ý hợp lệ;
// người đoán đoán sai / đúng tùy may mắn (tối đa 3 lần), một số bạn rớt mạng và kết nối lại; kiểm tra không lộ từ khóa
// cho người đoán, công bố sau mỗi lượt, kết quả cuối và độ trễ.
// Chỉ dùng cho kiểm thử – các phòng chơi thực tế không bao giờ có học sinh ảo.
// Cách dùng: node tests/load-test.js [URL] [số học sinh]   (mặc định http://localhost:3000, 45)
// Biến môi trường: ROUNDS=5 CLUE_SEC=15 GUESS_SEC=25 SMART=0.6
'use strict';
const { io } = require('socket.io-client');

const BASE = process.argv[2] || process.env.TEST_URL || 'http://localhost:3000';
const N = +(process.argv[3] || process.env.PLAYERS || 45);
const ROUNDS = +(process.env.ROUNDS || 5), CLUE_SEC = +(process.env.CLUE_SEC || 15), GUESS_SEC = +(process.env.GUESS_SEC || 25);
const SMART = +(process.env.SMART || 0.6);
const AGENT = process.env.HTTPS_AGENT ? require(process.env.HTTPS_AGENT) : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lat = { clue: [], guess: [], join: [] };
const stats = { clues: 0, whistles: 0, guesses: 0, correct: 0, wrong: 0, errors: [], reconnects: 0, phases: {}, finals: 0, feedbacks: 0, actErr: {}, leakChecks: 0 };
let cookie = '';
async function http(path, opts = {}) {
  const r = await fetch(BASE + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.arrayBuffer();
  if (!r.ok) throw new Error(`${path}: ${data.error || r.status}`);
  return { status: r.status, data };
}
const sock = (extra = {}) => io(BASE, { transports: ['websocket'], forceNew: true, ...(AGENT ? { agent: AGENT } : {}), ...extra });
const emit = (s, ev, d) => new Promise(res => { const t = setTimeout(() => res({ error: 'timeout' }), 15000); s.emit(ev, d, (r) => { clearTimeout(t); res(r || {}); }); });
const errOf = (k, r) => { if (r && r.error) { const key = `${k}: ${r.error}`; stats.actErr[key] = (stats.actErr[key] || 0) + 1; } };
let CARDS = [];   // thẻ gốc của giáo viên – chỉ để học sinh mô phỏng biết đáp án (trong kiểm thử)
const WORDS = new Set();
const SAFE_CLUES = ['Hãy nhớ lại bài học hôm trước nhé', 'Thứ này rất quen thuộc với cả lớp', 'Em thường gặp trong sách giáo khoa', 'Nghĩ về ví dụ thầy cô đã nêu'];

class Bot {
  constructor(i, code) { this.i = i; this.code = code; this.s = null; this.key = null; this.self = null; this.phase = null; this.final = null; this.turnSeen = ''; }
  attach() {
    this.s = sock();
    this.s.on('self', d => {
      this.self = d; const tv = d.tv;
      if (tv && tv.role === 'guesser') { stats.leakChecks++; const js = JSON.stringify({ ...tv, mine: null }); for (const w of WORDS) if (js.includes(`"${w}"`)) stats.errors.push('người đoán nhận được từ khóa'); if (tv.card) stats.errors.push('người đoán nhận được thẻ'); }
      this.onSelf();
    });
    this.s.on('phase', d => { this.phase = d; if (this.i === 0) stats.phases[d.phase] = (stats.phases[d.phase] || 0) + 1; if (d.host) stats.errors.push('học sinh nhận được dữ liệu của màn trình chiếu'); this.onSelf(); });
    this.s.on('feedback', d => { stats.feedbacks++; if (!d.word) stats.errors.push('công bố thiếu từ khóa'); });
    this.s.on('final', d => { this.final = d; stats.finals++; });
    this.s.on('kicked', d => stats.errors.push('bị mời ra: ' + d.reason));
  }
  async join(name) {
    this.attach(); const t0 = Date.now();
    const r = await emit(this.s, 'player:join', { code: this.code, name, look: { avatar: pick(['bunny', 'bear', 'cat', 'pup', 'frog', 'chick', 'panda', 'fox']), color: this.i % 8 } });
    lat.join.push(Date.now() - t0);
    if (r.error) throw new Error('join: ' + r.error);
    this.key = r.key;
  }
  onSelf() {
    const tv = this.self?.tv; const ph = this.phase?.phase;
    if (!tv || tv.waiting || !['clue', 'guess'].includes(ph)) return;
    const sig = `${tv.round}:${tv.role}:${ph}`; if (sig === this.turnSeen) return; this.turnSeen = sig;
    if (tv.role === 'giver' && ph === 'clue') this.give(tv.round);
    if (tv.role === 'guesser' && ph === 'guess') this.guessLoop(tv.round);
  }
  card() { const w = this.self?.tv?.card?.word; return CARDS.find(c => c.data.word === w); }
  async give(round) {
    await sleep(1500 + Math.random() * 4000);
    const q = this.card(); if (!q) { stats.errors.push('không tìm thấy thẻ gốc'); return; }
    // thử một gợi ý chạm từ cấm (viết hoa, không dấu) → phải bị còi
    if (q.data.banned?.length && Math.random() < 0.5) {
      const b = q.data.banned[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase();
      const t0 = Date.now(); const r = await emit(this.s, 'player:clue', { round, text: `Nó liên quan tới ${b} đó` }); lat.clue.push(Date.now() - t0);
      if (r.reason === 'banned') stats.whistles++; else if (!r.error && r.reason !== 'three') stats.errors.push('gợi ý chứa từ cấm không bị chặn: ' + q.data.word);
      await sleep(600);
    }
    const tv = this.self?.tv; if (!tv || tv.round !== round) return;
    const text = tv.mode === 'three' ? pick(['Nhớ bài học', 'Quen thuộc lắm', 'Sách giáo khoa']) : pick(SAFE_CLUES);
    const t0 = Date.now(); const r = await emit(this.s, 'player:clue', { round, text }); lat.clue.push(Date.now() - t0);
    if (r.ok) stats.clues++; else if (r.reason === 'banned') { const r2 = await emit(this.s, 'player:clue', { round, text: 'Cố lên nào' }); if (r2.ok) stats.clues++; else errOf('clue', r2); } else errOf('clue', r);
    if (Math.random() < 0.04) await this.reconnect();
  }
  async guessLoop(round) {
    // người đoán có thể đọc từ khóa trong dữ liệu gốc (chỉ trong kiểm thử) để mô phỏng đoán đúng/sai
    for (let k = 0; k < 3; k++) {
      await sleep(1200 + Math.random() * (GUESS_SEC * 250));
      const tv = this.self?.tv; if (!tv || tv.round !== round || this.phase?.phase !== 'guess' || tv.role !== 'guesser') return;
      if (tv.mine?.ok || (tv.mine?.tries?.length || 0) >= 3) return;
      if (!tv.clues?.length) { k--; await sleep(800); continue; }
      const right = Math.random() < SMART;
      const word = right ? this.answerFor(tv) : pick(['máy tính', 'con mèo', 'điện thoại', 'cái bàn', 'quả táo']);
      if (!word) return;
      const t0 = Date.now(); const r = await emit(this.s, 'player:guess', { round, text: right && Math.random() < 0.3 ? word.toUpperCase() : word }); lat.guess.push(Date.now() - t0);
      if (r.error) { errOf('guess', r); if (/hết thời gian|Chưa đến lúc/.test(r.error)) return; continue; }
      stats.guesses++; if (r.ok) { stats.correct++; return; } if (!r.close) stats.wrong++;
      if (right && !r.ok && !r.close) stats.errors.push('đáp án đúng bị chấm sai');
      if (Math.random() < 0.03) { await this.reconnect(); return; }
    }
  }
  // tra từ khóa theo đội (chỉ trong kiểm thử – dùng màn hình giáo viên đọc từ thẻ người gợi ý cùng đội)
  answerFor(tv) { const g = BOTS.find(b => b.self?.tv?.role === 'giver' && b.self?.team?.id === this.self?.team?.id && b.self.tv.round === tv.round); return g?.self?.tv?.card?.word || null; }
  async reconnect() {
    this.s.disconnect(); await sleep(800 + Math.random() * 1500); this.attach();
    const rj = await emit(this.s, 'player:join', { code: this.code, key: this.key }); if (rj.error) stats.errors.push('kết nối lại thất bại: ' + rj.error); else stats.reconnects++;
  }
}
const BOTS = [];

const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
async function main() {
  console.log(`Kiểm thử tải ${BASE} với ${N} học sinh, ${ROUNDS} lượt (gợi ý ${CLUE_SEC}s + suy luận ${GUESS_SEC}s)`);
  const email = `tai${Date.now()}@kiemthu.vn`;
  await http('/api/auth/register', { method: 'POST', body: { email, name: 'Giáo viên kiểm thử', password: 'kiemthu123' } });
  const sets = (await http('/api/sets')).data; const set = sets.find(s => /6 chế độ/.test(s.title)) || sets[0];
  CARDS = (await http(`/api/sets/${set.id}`)).data.questions.filter(q => q.type === 'keyword');
  CARDS.forEach(c => WORDS.add(c.data.word));
  const room = (await http('/api/rooms', { method: 'POST', body: { setId: set.id, settings: { rounds: ROUNDS, clueSec: CLUE_SEC, guessSec: GUESS_SEC, className: 'Tải' } } })).data;
  console.log('Phòng', room.code);
  const host = sock({ extraHeaders: { cookie } }); let hst = null, hph = null; const hostTurns = [];
  host.on('state', s => { hst = s; if (s.turn_ && !s.turn_.closed) { const js = JSON.stringify(s.turn_); for (const w of WORDS) if (js.includes(`"word":"${w}"`)) stats.errors.push('màn chiếu lộ từ khóa khi đang chơi'); } });
  host.on('phase', p => { hph = p; if (p.phase === 'clue') hostTurns.push(p.round); });
  await new Promise(r => host.on('connect', r)); const hj = await emit(host, 'host:join', room.code); if (hj.error) throw new Error(hj.error);
  const t0 = Date.now();
  await Promise.all([...Array(N)].map(async (_, i) => { await sleep(Math.random() * 4000); const b = new Bot(i, room.code); BOTS.push(b); try { await b.join('HS ' + (i + 1)); } catch (e) { stats.errors.push(e.message); } }));
  console.log(`${BOTS.length} học sinh vào phòng sau ${((Date.now() - t0) / 1000).toFixed(1)}s; màn chiếu thấy ${hst?.players.length}`);
  await sleep(800);
  const st = await emit(host, 'host:start'); if (st.error) throw new Error(st.error);
  await sleep(1500); console.log(`Chia ${hst?.teams?.length} đội: ${hst?.teams?.map(t => t.members.length).join(', ')}`);
  await emit(host, 'host:next');
  const tStart = Date.now();
  while (!['results', 'ended'].includes(hph?.phase) && Date.now() - tStart < (ROUNDS * (CLUE_SEC + GUESS_SEC + 15) + 90) * 1000) {
    await sleep(1000);
    if (hph?.phase === 'summary' && Date.now() - (hph._t || (hph._t = Date.now())) > 4000) await emit(host, 'host:next');
  }
  await sleep(2500);
  const mem = (await http('/health')).data;
  const teams = hst?.teams || [];
  console.log('\nKẾT QUẢ');
  console.log(' Các pha (học sinh 1 thấy):', JSON.stringify(stats.phases));
  console.log(` Gợi ý hợp lệ: ${stats.clues}; còi từ cấm: ${stats.whistles}; lượt đoán: ${stats.guesses} (đúng ${stats.correct}, sai ${stats.wrong}); kết nối lại ${stats.reconnects}; kiểm tra lộ từ khóa ${stats.leakChecks} lần`);
  console.log(` Công bố nhận được: ${stats.feedbacks}; kết quả cuối: ${stats.finals}/${N}`);
  console.log(` Độ trễ: gợi ý trung vị ${pct(lat.clue, 0.5)}ms p95 ${pct(lat.clue, 0.95)}ms; đoán trung vị ${pct(lat.guess, 0.5)}ms p95 ${pct(lat.guess, 0.95)}ms tối đa ${Math.max(0, ...lat.guess)}ms; vào phòng p95 ${pct(lat.join, 0.95)}ms`);
  console.log(' Đội:', teams.map(t => `${t.name} ${t.score}đ ${t.rate}%`).join(' · '));
  console.log(' Danh hiệu:', JSON.stringify((hph?.results?.titles || []).map(t => `${t.name}: ${t.player ? t.player.name : 'Đội ' + t.team?.name}`)));
  console.log(' Máy chủ:', JSON.stringify(mem));
  if (Object.keys(stats.actErr).length) console.log(' Lỗi thao tác (đúng luật sẽ bị chặn):', JSON.stringify(stats.actErr));
  const errs = [...new Set(stats.errors)];
  const okAll = !errs.length && stats.finals === N && stats.feedbacks >= N * ROUNDS * 0.9 && (hph?.results?.titles?.length || 0) >= 3 && stats.correct > 0;
  console.log(errs.length ? ' LỖI: ' + errs.slice(0, 10).join(' | ') : ' Không có lỗi.');
  console.log(okAll ? '\nĐẠT' : '\nCHƯA ĐẠT');
  for (const b of BOTS) b.s?.disconnect(); host.disconnect();
  process.exit(okAll ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(1); });

// Kiểm thử nhanh toàn hệ thống Mật Ngữ Cấm: khởi động máy chủ trên CSDL tạm, kiểm tra tài khoản, bộ thẻ từ khóa,
// nhập tệp, chuyển câu hỏi thành thẻ nháp, một buổi chơi theo đội (gợi ý → suy luận → công bố), kiểm tra từ cấm có/không dấu,
// chống lộ từ khóa cho người đoán và màn chiếu, kết nối lại, vào muộn, giáo viên ẩn gợi ý, đổi vai, tổng kết, danh hiệu, báo cáo.
// Chạy: npm test
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { io } = require('socket.io-client');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-'));
let pass = 0, fail = 0; let cookie = '';
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  ĐẠT  ', name); } else { fail++; console.log('  LỖI  ', name, extra); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function http(p, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const r = await fetch(BASE + p, { method: opts.method || 'GET', headers: { ...(isForm ? {} : { 'Content-Type': 'application/json' }), cookie }, body: opts.body ? (isForm ? opts.body : JSON.stringify(opts.body)) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, ct, data: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const emit = async (s, ev, arg) => { if (/^player:(clue|guess)$/.test(ev)) { const w = 140 - (Date.now() - (s._last || 0)); if (w > 0) await sleep(w); s._last = Date.now(); } return new Promise((res) => { const t = setTimeout(() => res({ error: 'timeout' }), 5000); s.emit(ev, arg, (r) => { clearTimeout(t); res(r); }); }); };
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(60); } return false; };
const connect = async (extra = {}) => { const s = io(BASE, { transports: ['websocket'], forceNew: true, ...extra }); await new Promise(r => s.on('connect', r)); return s; };
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

// học sinh kiểm thử (chỉ dùng trong kiểm thử – phòng thật không bao giờ có học sinh ảo)
class Kid {
  constructor(name) { this.name = name; this.self = null; this.phase = null; this.fb = null; this.final = null; this.raw = []; this.teamFx = []; this.notices = []; }
  async join(code, extra = {}) {
    this.s = await connect(); this.wire();
    const r = await emit(this.s, 'player:join', { code, name: this.name, look: { avatar: 'bunny', color: 1 }, ...extra });
    if (r.ok) { this.key = r.key; this.id = r.playerId; this.code = code; }
    return r;
  }
  wire() {
    this.s.on('self', d => { this.self = d; if (d.tv && d.tv.role === 'guesser') this.raw.push(JSON.stringify(d.tv)); });
    this.s.on('phase', d => { this.phase = d; if (d.host) this.raw.push('HOST-DATA'); if (['clue', 'guess'].includes(d.phase)) this.raw.push(JSON.stringify(d)); });
    this.s.on('feedback', d => { this.fb = d; });
    this.s.on('teamFx', d => this.teamFx.push(d));
    this.s.on('notice', d => this.notices.push(d));
    this.s.on('final', d => { this.final = d; });
  }
  get tv() { return this.self && this.self.tv; }
}

async function main() {
  const srv = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, DATABASE_URL: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  const kids = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch { } await sleep(150); }
    console.log('1. Máy chủ & trang');
    for (const p of ['/', '/giao-vien', '/play', '/tu-hoc', '/trinh-chieu', '/js/play.js', '/js/host.js', '/js/stage.js', '/js/art.js', '/js/audio.js', '/js/qrender.js', '/js/shared/taboo.mjs', '/js/teacher.js', '/js/qeditor.js', '/js/solo.js', '/css/game.css', '/img/icon.svg', '/mau/he-mat-troi.png', '/vendor/katex/katex.min.js']) {
      const r = await fetch(BASE + p); ok(r.ok, `Tải ${p}`, r.status);
    }
    const idx = await (await fetch(BASE + '/')).text(); ok(idx.includes('MẬT NGỮ CẤM') && !/Bản Tin/i.test(idx), 'Trang chủ mang tên Mật Ngữ Cấm');
    const meta = (await (await fetch(BASE + '/api/meta')).json()); ok(Object.keys(meta.modes || {}).length === 6 && meta.types?.keyword && meta.teams?.length >= 12, 'Có đủ 6 chế độ, dạng thẻ từ khóa và các đội', JSON.stringify(Object.keys(meta)));

    console.log('2. Tài khoản giáo viên');
    ok((await http('/api/sets')).status === 401, 'Chưa đăng nhập thì không xem được bộ thẻ');
    ok((await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'Cô Mai', password: 'matkhau123' } })).data.ok, 'Đăng ký');
    ok((await http('/api/auth/register', { method: 'POST', body: { email: 'gv@truong.vn', name: 'X', password: 'matkhau123' } })).status >= 400, 'Không đăng ký trùng email');
    await http('/api/auth/logout', { method: 'POST' }); cookie = '';
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'sai' } })).status >= 400, 'Sai mật khẩu bị từ chối');
    ok((await http('/api/auth/login', { method: 'POST', body: { email: 'gv@truong.vn', password: 'matkhau123' } })).data.ok, 'Đăng nhập');

    console.log('3. Ngân hàng thẻ từ khóa');
    const sets0 = (await http('/api/sets')).data; const tin = sets0.find(x => /Tin học/.test(x.title)); const all6 = sets0.find(x => /6 chế độ/.test(x.title));
    ok(tin && all6, 'Có 2 bộ thẻ mẫu cho tài khoản mới', JSON.stringify(sets0.map(s => s.title)));
    const chk = (await http(`/api/sets/${all6.id}/card-check?rounds=6&teams=3`)).data;
    ok(chk.usable === 10 && N6(chk.modes), 'Kiểm tra bộ thẻ: đủ thẻ cho 6 chế độ', JSON.stringify(chk.modes));
    function N6(m) { return m && Object.values(m).every(v => v > 0); }
    const sid = (await http('/api/sets', { method: 'POST', body: { title: 'Bộ kiểm thử', subject: 'Tin học', grade: 'Lớp 6' } })).data.id; ok(sid, 'Tạo bộ thẻ');
    const add = (data) => http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'keyword', level: 1, points: 100, time_limit: 60, data } });
    ok((await add({ word: 'Thuật toán', alts: ['giải thuật'], banned: ['Bước', 'Giải quyết', 'Bài toán', 'Trình tự'], explanation: 'Dãy thao tác để giải quyết bài toán.' })).status === 200, 'Thêm thẻ Thuật toán');
    ok((await add({ word: '', banned: ['a'] })).status >= 400, 'Thẻ phải có từ khóa');
    ok((await add({ word: 'Vòng lặp', mode: 'code' })).status >= 400, 'Chế độ lập trình bắt buộc có đoạn mã');
    ok((await add({ word: 'Ảnh', mode: 'image' })).status >= 400, 'Chế độ hình ảnh bắt buộc có ảnh');
    const kc = async (text) => (await http('/api/taboo-check', { method: 'POST', body: { word: 'Thuật toán', alts: ['giải thuật'], banned: ['Bước', 'Giải quyết', 'Bài toán', 'Trình tự'], text } })).data;
    ok((await kc('Giống như một công thức hướng dẫn máy tính thực hiện công việc từ đầu đến cuối.')).hits.length === 0, 'Gợi ý hợp lệ trong ví dụ của đề bài được chấp nhận');
    ok((await kc('cac BUOC lam viec')).hits.includes('Bước'), 'Bắt từ cấm khi viết HOA và không dấu');
    ok((await kc('giai  quyet van de')).hits.includes('Giải quyết'), 'Bắt cụm từ cấm không dấu');
    ok((await kc('thuattoan nha')).hits.length > 0 && (await kc('T.H.U.A.T')).hits.length > 0, 'Bắt từ khóa viết liền hoặc đánh vần');
    ok((await kc('Cách làm một bài toán')).hits.includes('Bài toán'), 'Bắt từ cấm có dấu');
    ok((await kc('mấy thằng vcl')).bad, 'Phát hiện ngôn từ không phù hợp');
    // chuyển câu hỏi thành thẻ nháp
    const tpl = await http('/api/import/template'); ok(tpl.status === 200 && tpl.data.length > 5000, 'Tải tệp Excel mẫu');
    const fd = new FormData(); fd.append('file', new Blob([tpl.data]), 'mau.xlsx');
    const parsed = (await http('/api/import/parse', { method: 'POST', body: fd })).data;
    ok(parsed.questions?.length === 5 && parsed.drafts?.length === 3 && !parsed.errors.length, 'Nhập Excel mẫu: 5 thẻ + 3 thẻ nháp từ câu hỏi', JSON.stringify(parsed.errors));
    ok(parsed.drafts[0].data.word === 'Màn hình' && parsed.drafts[0].data.banned.length > 0 && parsed.drafts[2].needsWord, 'Thẻ nháp lấy đáp án đúng làm từ khóa; câu Đ/S cần giáo viên nhập từ khóa');
    const csv = new FormData(); csv.append('file', new Blob(['\ufeffTừ khóa,Từ cấm,Đáp án tương đương,Giải thích\nBiến,"Lưu trữ; Giá trị",biến số,Biến lưu giá trị\nBàn phím,Gõ; Phím,,Thiết bị vào\n']), 'the.csv');
    const pc = (await http('/api/import/parse', { method: 'POST', body: csv })).data;
    ok(pc.questions?.length === 2 && pc.questions[0].data.banned.join('|') === 'Lưu trữ|Giá trị' && pc.questions[0].data.alts[0] === 'biến số', 'Nhập CSV tiếng Việt', JSON.stringify(pc).slice(0, 300));
    const wt = (await http('/api/import/parse', { method: 'POST', body: { text: 'Thẻ 1: Rẽ nhánh\nTừ cấm: Nếu; Điều kiện\nGiải thích: Chọn lệnh theo điều kiện.\n\nCâu 1: Thiết bị dùng để in văn bản ra giấy là gì?\nA. Máy in\nB. Loa\nĐáp án: A' } })).data;
    ok(wt.questions.length === 1 && wt.drafts.length === 1 && wt.drafts[0].data.word === 'Máy in', 'Dán văn bản từ Word: thẻ và câu hỏi chuyển thành thẻ nháp', JSON.stringify(wt).slice(0, 200));
    ok((await http(`/api/sets/${sid}/questions/bulk`, { method: 'POST', body: { questions: [...pc.questions, ...wt.questions, { ...wt.drafts[0], data: { ...wt.drafts[0].data, banned: ['In', 'Giấy'] } }] } })).status === 200, 'Lưu thẻ đã nhập và thẻ nháp đã duyệt');
    const mine = (await http(`/api/sets/${sid}`)).data.questions; ok(mine.length === 5 && mine.every(q => q.type === 'keyword'), 'Bộ thẻ có 5 thẻ từ khóa');
    const q2 = (await http(`/api/sets/${sid}/questions`, { method: 'POST', body: { type: 'single', level: 1, points: 100, time_limit: 30, data: { text: 'Đơn vị đo dung lượng nhỏ nhất?', options: ['Bit', 'Byte'], correct: 0 } } }));
    const dr = (await http(`/api/sets/${sid}/drafts`, { method: 'POST' })).data; ok(dr.drafts.length === 1 && dr.drafts[0].data.word === 'Bit', 'Chuyển câu hỏi trong bộ thành thẻ nháp');
    await http(`/api/questions/${q2.data.id}`, { method: 'DELETE' });
    ok((await http(`/api/questions/${mine[0].id}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản thẻ');
    ok((await http(`/api/sets/${sid}/duplicate`, { method: 'POST' })).status === 200, 'Nhân bản bộ thẻ');

    console.log('4. Phòng chơi theo đội');
    const raws = (await http(`/api/sets/${all6.id}`)).data.questions; const byWord = (w) => raws.find(q => q.data.word === w);
    const room = (await http('/api/rooms', { method: 'POST', body: { setId: all6.id, settings: { rounds: 4, teamSize: 4, clueSec: 15, guessSec: 25, modes: ['taboo', 'image', 'code', 'example'], events: true, className: '7A<b>' } } })).data;
    ok(room.code && /^\d{6}$/.test(room.code), 'Tạo phòng, mã 6 số');
    const info = (await http(`/api/rooms/${room.code}/info`)).data; ok(info.qr?.startsWith('data:image/png') && info.url.includes(room.code), 'Mã QR & link tham gia');
    const host = await connect({ extraHeaders: { cookie } }); host.fx = []; host.on('fx', e => host.fx.push(e)); host.on('state', s => host.state = s); host.on('phase', p => host.phase = p);
    ok((await emit(host, 'host:join', room.code)).ok, 'Giáo viên điều khiển phòng');
    const stranger = await connect();
    ok((await emit(stranger, 'host:join', room.code)).error, 'Người lạ không điều khiển được phòng');
    ok((await emit(stranger, 'host:start')).error, 'Người lạ không bắt đầu được buổi chơi');
    ok((await emit(stranger, 'player:join', { code: room.code, name: '' })).error, 'Bắt buộc nhập tên');
    ok((await emit(stranger, 'player:join', { code: room.code, name: 'đồ vcl' })).error, 'Chặn tên có từ ngữ không phù hợp');
    ok((await emit(stranger, 'player:clue', { round: 1, text: 'x' })).error, 'Chưa vào phòng thì không gửi được gợi ý');
    const names = ['An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Lan', 'Minh', 'Nga', 'Phúc', 'Quân'];
    for (const n of names) { const k = new Kid(n); kids.push(k); const r = await k.join(room.code); if (!r.ok) ok(false, 'Học sinh vào phòng ' + n, JSON.stringify(r)); }
    ok(await until(() => host.state?.players?.length === 12), 'Giáo viên thấy 12 học sinh', host.state?.players?.length);
    ok((await emit(kids[0].s, 'player:look', { avatar: 'fox', color: 3 })).ok, 'Đổi nhân vật trong phòng chờ');
    ok((await emit(host, 'host:start')).ok, 'Bắt đầu buổi chơi');
    ok(await until(() => kids.every(k => k.phase?.phase === 'intro' && k.self?.team)), 'Tự động chia đội, mọi bạn đều có đội');
    const teams = host.phase?.intro?.teams || host.state?.teams || [];
    ok(teams.length === 3 && teams.every(t => t.members.length === 4), 'Chia 3 đội × 4 bạn', JSON.stringify(teams.map(t => t.members.length)));
    ok(kids.filter(k => k.self.team.id === kids[0].self.team.id).every(k => k.self.team.name === kids[0].self.team.name), 'Học sinh biết đội của mình');
    await sleep(900); await emit(host, 'host:next');

    // --- lượt 1
    ok(await until(() => kids.every(k => k.tv && k.tv.round === 1)), 'Lượt 1 bắt đầu, mọi bạn nhận vai');
    const teamIds = [...new Set(kids.map(k => k.self.team.id))];
    const giverOf = (tid) => kids.find(k => k.self.team.id === tid && k.tv?.role === 'giver');
    ok(teamIds.every(tid => kids.filter(k => k.self.team.id === tid && k.tv.role === 'giver').length === 1), 'Mỗi đội có đúng một người gợi ý');
    const givers1 = teamIds.map(tid => giverOf(tid)?.id);
    const words = teamIds.map(tid => giverOf(tid).tv.card.word);
    ok(new Set(words).size === teamIds.length, 'Mỗi đội nhận một thẻ khác nhau', words.join(', '));
    ok(kids.every(k => k.tv.role === 'giver' || (!k.tv.card && !words.some(w => k.raw.join(' ').includes(w)))), 'Người đoán không bao giờ nhận được từ khóa');
    const g0 = giverOf(teamIds[0]); const card0 = byWord(g0.tv.card.word); const mates0 = kids.filter(k => k.self.team.id === teamIds[0] && k !== g0);
    ok(g0.tv.card.banned.length > 0, 'Người gợi ý thấy từ khóa và danh sách từ cấm');
    const bad = await emit(g0.s, 'player:clue', { round: 1, text: `Nó là ${fold(card0.data.banned[0]).toUpperCase()} đó` });
    ok(bad.ok === false && bad.reason === 'banned', 'Gợi ý chứa từ cấm (viết hoa, bỏ dấu) bị từ chối, yêu cầu diễn đạt lại', JSON.stringify(bad));
    ok(await until(() => host.fx.some(e => e.type === 'whistle')), 'Còi vui nhộn + MC giơ biển cảnh báo trên màn chiếu');
    ok(await until(() => mates0.every(k => k.teamFx.some(e => e.type === 'whistle'))), 'Đồng đội được báo người gợi ý vừa chạm từ cấm');
    const self0 = (await emit(g0.s, 'player:clue', { round: 1, text: card0.data.word })); ok(self0.ok === false && self0.reason === 'banned', 'Không được nói chính từ khóa');
    ok((await emit(mates0[0].s, 'player:clue', { round: 1, text: 'abc' })).error, 'Người đoán không gửi được gợi ý');
    ok((await emit(mates0[0].s, 'player:guess', { round: 1, text: 'abc' })).error, 'Chưa đến lúc đoán thì không đoán được');
    const clue0 = await emit(g0.s, 'player:clue', { round: 1, text: 'Hãy nghĩ tới bài học hôm qua nhé các bạn' });
    ok(clue0.ok, 'Gợi ý hợp lệ được chấp nhận', JSON.stringify(clue0));
    ok(await until(() => mates0.every(k => k.tv?.clues?.length === 1)), 'Đồng đội nhận được lời gợi ý');
    ok(await until(() => host.state?.turn_?.teams?.find(t => t.team === teamIds[0])?.clues?.length === 1), 'Màn chiếu thấy lời gợi ý để giáo viên kiểm duyệt');
    ok(!JSON.stringify(host.state.turn_).includes(card0.data.word) && !JSON.stringify(host.phase).includes(`"word":"${card0.data.word}"`), 'Màn chiếu không lộ từ khóa khi đang chơi');
    // các đội còn lại gửi gợi ý → chuyển sớm sang suy luận
    for (const tid of teamIds.slice(1)) { const g = giverOf(tid); const r = await emit(g.s, 'player:clue', { round: 1, text: g.tv.mode === 'three' ? 'Nghĩ kỹ nhé' : 'Một gợi ý thú vị dành cho đội mình' }); if (!r.ok) ok(false, 'gợi ý đội ' + tid, JSON.stringify(r)); }
    ok(await until(() => kids.every(k => k.phase?.phase === 'guess'), 6000), 'Mọi đội đã gợi ý → chuyển sớm sang suy luận');
    const TB = await import('../public/js/shared/taboo.mjs');
    const extraText = ['Thêm chút nữa', 'Nghĩ thêm chút', 'Cố lên nào', 'Gần lắm rồi'].find(t => !TB.findBanned(t, TB.bannedList(card0.data)).length);
    const extra = await emit(g0.s, 'player:clue', { round: 1, text: extraText }); ok(extra.ok, 'Người gợi ý được gợi ý thêm khi đồng đội đang đoán', JSON.stringify(extra) + ' ' + g0.tv.mode);
    const cid = host.state?.turn_?.teams?.find(t => t.team === teamIds[0])?.clues?.[0]?.id;
    ok((await emit(host, 'host:hideClue', cid)).ok, 'Giáo viên ẩn một lời gợi ý');
    ok(await until(() => mates0.every(k => k.tv?.clues?.length === 1) && g0.notices.length), 'Gợi ý bị ẩn biến mất khỏi máy đồng đội, người gợi ý được báo');
    // đoán
    const w1 = await emit(mates0[0].s, 'player:guess', { round: 1, text: 'con mèo' }); ok(w1.ok === false && w1.left === 2, 'Đoán sai: còn 2 lần, không bị loại');
    ok(await until(() => host.fx.some(e => e.type === 'funny' && e.text === 'con mèo' && !e.name)), 'MC đổi biểu cảm khi nhận câu trả lời thú vị (ẩn danh)');
    const right = fold(card0.data.word).toUpperCase();
    const r1 = await emit(mates0[0].s, 'player:guess', { round: 1, text: right }); ok(r1.ok && r1.points === 70, 'Đoán đúng (VIẾT HOA, không dấu) ở lần 2 được 70% điểm', JSON.stringify(r1));
    if (card0.data.alts.length) { const r2 = await emit(mates0[1].s, 'player:guess', { round: 1, text: card0.data.alts[0] }); ok(r2.ok && r2.points === 100, 'Đáp án tương đương do giáo viên đặt được chấp nhận', JSON.stringify(r2)); }
    else { const r2 = await emit(mates0[1].s, 'player:guess', { round: 1, text: card0.data.word }); ok(r2.ok && r2.points === 100, 'Đoán đúng lần đầu được trọn điểm'); }
    ok((await emit(mates0[1].s, 'player:guess', { round: 1, text: card0.data.word })).error, 'Đã đúng thì không đoán lại');
    ok((await emit(g0.s, 'player:guess', { round: 1, text: card0.data.word })).error, 'Người gợi ý không được đoán');
    ok((await emit(mates0[2].s, 'player:guess', { round: 1, text: 'đồ vcl' })).reason === 'bad', 'Đáp án có từ ngữ không phù hợp bị chặn');
    for (let i = 0; i < 3; i++) await emit(mates0[2].s, 'player:guess', { round: 1, text: 'sai ' + i });
    ok((await emit(mates0[2].s, 'player:guess', { round: 1, text: card0.data.word })).error, 'Tối đa 3 lần đoán mỗi lượt');
    // ngắt kết nối & kết nối lại
    const L = mates0[0]; L.s.disconnect(); await sleep(200);
    L.s = await connect(); L.wire(); const rj = await emit(L.s, 'player:join', { code: room.code, key: L.key });
    ok(rj.ok && rj.playerId === L.id, 'Kết nối lại giữ nguyên người chơi');
    ok(await until(() => L.tv?.mine?.ok === true && L.self.knowledge === 70), 'Kết nối lại: giữ đáp án và điểm', JSON.stringify(L.tv?.mine));
    // vào muộn
    const late = new Kid('Muộn'); kids.push(late); ok((await late.join(room.code)).ok, 'Học sinh vào muộn');
    ok(await until(() => late.self?.team && late.tv?.role === 'guesser'), 'Vào muộn: được xếp vào đội ít người nhất và đoán ngay');
    await emit(host, 'host:pause'); ok((await emit(mates0[1].s, 'player:guess', { round: 1, text: 'x' })).error, 'Tạm dừng thì không đoán được'); await emit(host, 'host:resume');
    await sleep(900); await emit(host, 'host:next');
    ok(await until(() => kids.every(k => k.phase?.phase === 'feedback' && k.fb?.round === 1)), 'Công bố từ khóa và giải thích sau lượt');
    ok(g0.fb.word === card0.data.word && g0.fb.explanation && mates0[0].fb.mine.ok && g0.fb.correct === 2, 'Phản hồi: từ khóa, giải thích, kết quả cá nhân và đội', JSON.stringify(g0.fb).slice(0, 200));
    ok(g0.fb.express > 0 || g0.self.express > 0, 'Người gợi ý được điểm diễn đạt theo tỉ lệ đồng đội đoán đúng');

    // --- các lượt tiếp theo: vai được luân phiên, có tình huống bất ngờ
    const seenModes = new Set([kids[0].phase.feedback?.mode]); let rotated = true; let events = new Set();
    for (let r = 2; r <= 4; r++) {
      await sleep(900); await emit(host, 'host:next');
      if (!await until(() => kids.every(k => k.tv && k.tv.round === r))) { ok(false, `Lượt ${r} bắt đầu`); break; }
      if (kids[0].phase.event) kids[0].phase.event.split('+').forEach(e => events.add(e));
      seenModes.add(kids[0].phase.mode);
      for (const tid of teamIds) {
        const g = giverOf(tid); if (!g) continue; if (r === 2 && givers1.includes(g.id)) rotated = false;
        const q = byWord(g.tv.card.word);
        if (g.tv.mode === 'image') ok(!!g.tv.card.media?.url, 'Hình ảnh bí mật chỉ người gợi ý thấy');
        if (g.tv.mode === 'code') { ok(!!g.tv.card.code, 'Đoạn mã bí mật chỉ người gợi ý thấy'); const cr = await emit(g.s, 'player:clue', { round: r, text: q.data.code.split('\n')[0] }); ok(cr.reason === 'code' || cr.reason === 'banned', 'Không được chép lại đoạn mã', JSON.stringify(cr)); }
        if (g.tv.mode === 'three') { const tr = await emit(g.s, 'player:clue', { round: r, text: 'một hai ba bốn' }); ok(tr.reason === 'three', 'Chế độ ba từ: gợi ý quá 3 từ bị từ chối'); }
        await emit(g.s, 'player:clue', { round: r, text: g.tv.mode === 'three' ? 'nghĩ kỹ nào' : 'Gợi ý số ' + r + ' của đội mình' });
      }
      ok(await until(() => kids.every(k => k.phase?.phase === 'guess'), 6000), `Lượt ${r}: chuyển sang suy luận`);
      for (const k of kids) if (k.tv?.role === 'guesser' && k.tv.clues.length) { const w = byWord(giverOf(k.self.team.id).tv.card.word).data.word; await emit(k.s, 'player:guess', { round: r, text: Math.random() < 0.6 ? w : 'chưa biết' }); }
      await sleep(900); await emit(host, 'host:next');
      ok(await until(() => kids.every(k => k.phase?.phase === 'feedback')), `Lượt ${r}: công bố từ khóa`);
    }
    ok(rotated, 'Vai người gợi ý được luân phiên tự động');
    ok(seenModes.size >= 3, 'Các chế độ giáo viên chọn được dùng lần lượt', [...seenModes].join(','));
    ok(events.has('three') || events.has('swap'), 'Có tình huống bất ngờ (vòng ba từ / đổi vai)', [...events].join(','));
    await sleep(900); await emit(host, 'host:next');
    ok(await until(() => kids.every(k => k.phase?.phase === 'summary')), 'Tổng kết kiến thức');
    const sm = kids[0].phase.summary; ok(sm.cards.length >= 4 && sm.cards.every(c => c.word && 'explanation' in c) && Array.isArray(sm.missed), 'Tổng kết: các từ khóa, giải thích, từ khóa lớp chưa đoán được');
    await sleep(900); await emit(host, 'host:next');
    ok(await until(() => kids.every(k => k.phase?.phase === 'results' && k.final)), 'Công bố kết quả & kết quả cá nhân');
    const res = kids[0].phase.results;
    ok(res.titles.length === 4 && res.titles.map(t => t.key).join() === 'speaker,thinker,expert,team', 'Bốn danh hiệu: diễn đạt, suy luận, kiến thức, đồng đội hiểu ý', JSON.stringify(res.titles.map(t => t.key)));
    ok(new Set(res.titles.filter(t => t.player).map(t => t.player.id)).size === 3, 'Danh hiệu cá nhân trao cho ba bạn khác nhau');
    ok(res.teams.length === 3 && res.teams[0].score >= res.teams[1].score, 'Bảng xếp hạng đội');
    ok(kids[0].final.knowledge >= 0 && 'express' in kids[0].final && kids[0].final.words.length === 4, 'Kết quả cá nhân tách điểm kiến thức và diễn đạt, có danh sách từ khóa', JSON.stringify(kids[0].final).slice(0, 200));
    ok(host.fx.some(e => e.type === 'correct') && host.fx.some(e => e.type === 'clue'), 'Màn chiếu nhận hiệu ứng đoán đúng / gợi ý');
    ok(!kids.some(k => k.raw.includes('HOST-DATA')), 'Học sinh không nhận dữ liệu dành cho màn chiếu');
    await sleep(900); await emit(host, 'host:next'); await sleep(400);

    console.log('5. Báo cáo');
    const rep = (await http(`/api/sessions/${room.sessionId}/report`)).data;
    ok(rep.students.length === 13 && rep.teams.length === 3 && rep.cards.length >= 4 && rep.turns.length === 12, 'Báo cáo: học sinh, đội, thẻ, các lượt', JSON.stringify({ s: rep.students?.length, t: rep.teams?.length, c: rep.cards?.length, u: rep.turns?.length }));
    ok(rep.students.some(s => s.express > 0) && rep.students.some(s => s.knowledge > 0) && rep.students.some(s => s.fouls > 0), 'Báo cáo tách kiến thức / diễn đạt / chạm từ cấm');
    ok(rep.detail.some(d => d.role === 'Gợi ý') && rep.detail.some(d => d.role === 'Đoán'), 'Chi tiết lời gợi ý và đáp án');
    for (const f of ['xlsx', 'csv', 'pdf']) { const r = await http(`/api/sessions/${room.sessionId}/export.${f}`); ok(r.status === 200 && r.data.length > 150, `Xuất ${f.toUpperCase()}`, r.status + ' ' + String(r.data).slice(0, 200)); }
    const csvRep = (await http(`/api/sessions/${room.sessionId}/export.csv`)).data.toString('utf8'); ok(csvRep.includes('Bình') && csvRep.charCodeAt(0) === 0xfeff, 'CSV giữ đúng tiếng Việt');
    ok((await http('/api/sessions')).data.length === 1, 'Lịch sử các buổi chơi');

    console.log('6. Phòng nhỏ, mất kết nối người gợi ý');
    const room2 = (await http('/api/rooms', { method: 'POST', body: { setId: tin.id, settings: { rounds: 2, modes: ['taboo'], events: false } } })).data;
    const h2 = await connect({ extraHeaders: { cookie } }); h2.fx = []; h2.on('fx', e => h2.fx.push(e)); await emit(h2, 'host:join', room2.code);
    const one = new Kid('Một'); kids.push(one); await one.join(room2.code);
    ok((await emit(h2, 'host:start')).error, 'Cần ít nhất 2 học sinh để chơi theo đội');
    const small = ['Hai', 'Ba'].map(n => new Kid(n)); kids.push(...small); for (const k of small) await k.join(room2.code);
    ok((await emit(h2, 'host:start')).ok, 'Lớp 3 bạn: một đội');
    await until(() => one.phase?.phase === 'intro'); await sleep(900); await emit(h2, 'host:next');
    const trio = [one, ...small]; ok(await until(() => trio.every(k => k.tv?.round === 1)), 'Phòng nhỏ: lượt 1');
    const gv = trio.find(k => k.tv.role === 'giver'); gv.s.disconnect();
    ok(await until(() => trio.filter(k => k !== gv).some(k => k.tv?.role === 'giver'), 12000), 'Người gợi ý mất kết nối → đồng đội thay vai');
    ok(h2.fx.some(e => e.type === 'event' && e.key === 'swap'), 'Màn chiếu báo đổi vai');
    await emit(h2, 'host:end'); await sleep(300); await emit(h2, 'host:end');
    ok(await until(() => trio.find(k => k !== gv).phase?.phase === 'results'), 'Giáo viên kết thúc sớm → kết quả');

    console.log('7. Tự học (phòng riêng một học sinh)');
    const pr = (await http(`/api/sets/${tin.id}/practice`, { method: 'POST', body: { enabled: true } })).data; ok(pr.code, 'Bật link tự học');
    const ps = (await http(`/api/practice/${pr.code}`)).data; ok(ps.cards >= 5 && !/Vòng lặp|Mật khẩu|banned|"word"/.test(JSON.stringify(ps)), 'Thông tin bộ tự học không lộ từ khóa', JSON.stringify(ps).slice(0, 160));
    const solo = new Kid('Tú'); kids.push(solo); solo.s = await connect(); solo.wire();
    const sj = await emit(solo.s, 'solo:join', { practiceCode: pr.code, name: 'Tú', look: { avatar: 'cat', color: 2 } }); ok(sj.ok, 'Vào phòng tự học', JSON.stringify(sj));
    await emit(solo.s, 'solo:start');
    ok(await until(() => solo.tv?.role === 'guesser' && solo.tv.clues.length, 12000), 'Tự học: MC robot tự gợi ý');
    ok(await until(() => solo.phase?.phase === 'guess', 8000), 'Tự học: đến lượt suy luận');
    const traw = (await http(`/api/sets/${tin.id}`)).data.questions;
    const sw = traw.find(q => solo.tv.clues.some(c => c.text === q.data.hint) || (solo.tv.code && q.data.code === solo.tv.code)) || traw[0];
    const sg = await emit(solo.s, 'player:guess', { round: solo.tv.round, text: sw.data.word }); ok(sg.ok, 'Tự học: chấm đúng', JSON.stringify(sg));
    ok(await until(() => solo.fb, 8000), 'Tự học: có công bố từ khóa');
    cookie = ''; ok((await http(`/api/sessions/${room.sessionId}/report`)).status === 401, 'Báo cáo được bảo vệ bằng đăng nhập');
    ok(!/TypeError|ReferenceError|SyntaxError|RangeError/.test(log), 'Máy chủ không báo lỗi', log.split('\n').filter(l => /TypeError|ReferenceError|SyntaxError|RangeError/.test(l)).slice(0, 3).join(' | '));
  } catch (e) { fail++; console.log('  LỖI   ngoại lệ', e); console.log(log.slice(-2000)); }
  finally { for (const k of kids) k.s?.disconnect(); srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  process.exit(fail ? 1 : 0);
}
main();

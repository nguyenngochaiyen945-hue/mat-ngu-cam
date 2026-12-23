// Mật Ngữ Cấm – Hiểu Ý Đồng Đội: dữ liệu và luật dùng chung cho trình duyệt và máy chủ.
// Cả lớp chia thành các đội 4–6 bạn, mọi đội chơi cùng lúc. Mỗi lượt, một bạn trong đội là người gợi ý:
// nhìn thẻ từ khóa bí mật, gõ lời gợi ý mà không dùng từ bị cấm; các bạn còn lại tự suy luận và nhập đáp án.

export const DEFAULTS = {
  joinSec: 60, introSec: 15,
  clueSec: 15, guessSec: 25, feedbackSec: 10,   // một lượt = 50 giây → 5 lượt = 250 giây
  rushGuessSec: 10,                              // lượt siêu tốc: chỉ 10 giây suy luận
  summarySec: 25, resultsSec: 10,
  rounds: 5, teamSize: 5, maxClues: 3, maxGuesses: 3, clueMax: 160,
};
export const MAX_ROUNDS = 10;
export const MIN_TEAM = 4, MAX_TEAM = 6;
export const roundSec = (clue = DEFAULTS.clueSec, guess = DEFAULTS.guessSec) => clue + guess + DEFAULTS.feedbackSec;
export function estimateSec(rounds = DEFAULTS.rounds, clue = DEFAULTS.clueSec, guess = DEFAULTS.guessSec) {
  return DEFAULTS.joinSec + DEFAULTS.introSec + rounds * roundSec(clue, guess) + DEFAULTS.summarySec + DEFAULTS.resultsSec;
}
export function suggestRounds(minutes = 6, clue = DEFAULTS.clueSec, guess = DEFAULTS.guessSec) {
  const play = minutes * 60 - DEFAULTS.joinSec - DEFAULTS.introSec - DEFAULTS.summarySec - DEFAULTS.resultsSec;
  return clamp(Math.round(play / roundSec(clue, guess)), 1, MAX_ROUNDS);
}

export const PHASES = {
  lobby: 'Phòng chờ', intro: 'Giới thiệu luật chơi', clue: 'Gợi ý', guess: 'Suy luận', feedback: 'Công bố từ khóa',
  summary: 'Tổng kết kiến thức', results: 'Công bố kết quả', ended: 'Đã kết thúc',
};

// ---------------- Sáu chế độ chơi ----------------
export const MODES = {
  taboo: { name: 'Cấm từ', color: '#ff4d8d', giver: 'Diễn đạt từ khóa nhưng KHÔNG dùng từ bị cấm.', guesser: 'Đọc gợi ý và đoán từ khóa.' },
  image: { name: 'Hình ảnh bí mật', color: '#ffb020', giver: 'Mô tả hình ảnh bí mật để đồng đội đoán từ khóa.', guesser: 'Người gợi ý đang mô tả một hình ảnh bí mật.', needs: 'media' },
  three: { name: 'Ba từ duy nhất', color: '#38bdf8', giver: 'Chỉ được dùng TỐI ĐA BA TỪ cho mỗi lời gợi ý.', guesser: 'Mỗi gợi ý chỉ có tối đa ba từ!' },
  code: { name: 'Bí mật lập trình', color: '#4ade80', giver: 'Diễn đạt CHỨC NĂNG của đoạn mã, không đọc lại mã.', guesser: 'Đoán khái niệm lập trình từ mô tả chức năng.', needs: 'code' },
  example: { name: 'Ví dụ thực tế', color: '#a78bfa', giver: 'Chỉ đưa ra VÍ DỤ THỰC TẾ trong cuộc sống.', guesser: 'Đoán khái niệm từ các ví dụ thực tế.' },
  rush: { name: 'Siêu tốc', color: '#ff7a3d', giver: 'Gợi ý thật nhanh – đồng đội chỉ có 10 giây!', guesser: 'Suy luận siêu tốc trong 10 giây!' },
};
export const MODE_KEYS = Object.keys(MODES);
// thẻ có dùng được cho chế độ này không (hình ảnh cần ảnh, lập trình cần đoạn mã)
export function cardFits(d, mode) {
  const m = MODES[mode]; if (!m) return false;
  if (m.needs === 'media') return !!(d.media && d.media.type === 'image' && d.media.url);
  if (m.needs === 'code') return !!String(d.code || '').trim();
  return true;
}
// Lời dẫn của MC robot
export const MC_LINES = {
  intro: 'Chào mừng các đội đến với Mật Ngữ Cấm! Gợi ý thông minh, tránh xa từ cấm và hiểu ý đồng đội nhé!',
  taboo: ['Từ khóa đã sẵn sàng. Nhớ nhé, từ cấm là… cấm!', 'Hộp bí mật đang rung lên! Người gợi ý chuẩn bị!'],
  image: ['Một hình ảnh bí mật vừa xuất hiện. Hãy mô tả thật khéo!', 'Chỉ người gợi ý mới thấy hình. Đồng đội, tập trung nào!'],
  three: ['Thử thách ba từ! Ngắn gọn mà vẫn hiểu ý!', 'Chỉ ba từ thôi. Chọn từ nào cho đắt giá đây?'],
  code: ['Đoạn mã bí mật! Nó làm gì nhỉ?', 'Lập trình viên ơi, mô tả chức năng thôi, đừng đọc mã!'],
  example: ['Hãy kể một ví dụ trong cuộc sống!', 'Ví dụ thực tế là chìa khóa của lượt này!'],
  rush: ['Lượt siêu tốc! Mười giây thôi!', 'Nhanh tay, nhanh trí, siêu tốc!'],
};

// ---------------- Tình huống bất ngờ (không bao giờ làm mất điểm đã có) ----------------
export const EVENTS = {
  three: { name: 'Vòng thử thách ba từ', line: 'Bất ngờ! Lượt này là thử thách BA TỪ!' },
  swap: { name: 'Đổi vai bất ngờ', line: 'Đổi vai bất ngờ! Người gợi ý mới đã được chọn!' },
};
// Danh hiệu cuối buổi
export const TITLES = {
  speaker: { name: 'Bậc thầy diễn đạt', desc: 'Gợi ý giúp đồng đội đoán đúng nhiều nhất' },
  thinker: { name: 'Thiên tài suy luận', desc: 'Đoán đúng nhiều nhất, ít lần thử nhất' },
  expert: { name: 'Chuyên gia kiến thức', desc: 'Tổng điểm kiến thức cao nhất' },
  team: { name: 'Đồng đội hiểu ý nhất', desc: 'Đội có tỉ lệ đoán đúng cao nhất' },
};
export function classTitle(rate) {
  if (rate >= 0.85) return 'Lớp học thần giao cách cảm';
  if (rate >= 0.65) return 'Những bộ óc hiểu ý nhau';
  if (rate >= 0.4) return 'Đồng đội đang ăn ý dần';
  return 'Nhà diễn đạt tập sự đầy hứng khởi';
}

// ---------------- Đội chơi ----------------
export const TEAMS = [
  { name: 'Sao Băng', color: '#ff4d8d', icon: 'star' }, { name: 'Tia Chớp', color: '#ffc928', icon: 'bolt' },
  { name: 'Sóng Biển', color: '#38bdf8', icon: 'wave' }, { name: 'Lá Xanh', color: '#4ade80', icon: 'leaf' },
  { name: 'Ngọn Lửa', color: '#ff7a3d', icon: 'flame' }, { name: 'Mặt Trăng', color: '#a78bfa', icon: 'moon' },
  { name: 'Kim Cương', color: '#22d3c5', icon: 'gem' }, { name: 'Cầu Vồng', color: '#f472b6', icon: 'arc' },
  { name: 'Đỉnh Núi', color: '#94a3b8', icon: 'peak' }, { name: 'Mặt Trời', color: '#fb923c', icon: 'sun' },
  { name: 'Hành Tinh', color: '#818cf8', icon: 'ring' }, { name: 'Bông Tuyết', color: '#7dd3fc', icon: 'snow' },
  { name: 'Phi Thuyền', color: '#e879f9', icon: 'rocket' }, { name: 'Cỏ Bốn Lá', color: '#a3e635', icon: 'clover' },
  { name: 'Ngôi Sao Biển', color: '#fda4af', icon: 'sea' },
];
// Số đội và cỡ đội: mỗi đội 4–6 bạn (lớp rất nhỏ thì chỉ một đội)
export function teamSizes(n, target = DEFAULTS.teamSize) {
  if (n <= 0) return [];
  target = clamp(Math.round(target), MIN_TEAM, MAX_TEAM);
  if (n <= MAX_TEAM + 1) return [n];
  let k = Math.max(1, Math.round(n / target));
  while (k > 1 && n / k < MIN_TEAM) k--;
  while (n / k > MAX_TEAM) k++;
  const base = Math.floor(n / k), extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

// ---------------- Chuẩn hóa tiếng Việt & kiểm tra từ cấm ----------------
// bỏ dấu, chữ thường, đ → d, mọi ký tự không phải chữ/số thành khoảng trắng
export function fold(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
export const tokens = (s) => fold(s).split(' ').filter(Boolean);
const STOP = new Set(['va', 'la', 'cua', 'cac', 'nhung', 'mot', 'co', 'the', 'trong', 'cho', 'voi', 'de', 'khi', 'thi', 'o', 'a', 'an', 'the', 'of', 'to', 'in']);
// tách từ giữ cả dạng có dấu (a) và dạng bỏ dấu (f); plain = người viết không gõ dấu
export function rawTokens(s) {
  return String(s || '').normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    .map(a => { const f = fold(a).replace(/ /g, ''); return { a, f, plain: a === f }; }).filter(t => t.f);
}
// danh sách cụm cần chặn của một thẻ: từ cấm do giáo viên đặt + từ khóa, cách viết khác và các tiếng chính của từ khóa
export function bannedList(d) {
  const out = []; const seen = new Set();
  const add = (text, kind) => { const r = rawTokens(text); if (!r.length) return; const k = r.map(x => x.a).join(' '); if (seen.has(k)) return; seen.add(k); out.push({ text: String(text).trim(), kind, r, t: r.map(x => x.f) }); };
  add(d.word, 'key'); (d.alts || []).forEach(a => add(a, 'key'));
  (d.banned || []).forEach(b => add(b, 'ban'));
  const r = rawTokens(d.word); if (r.length > 1) r.forEach(x => { if (x.f.length >= 2 && !STOP.has(x.f)) add(x.a, 'part'); });
  return out;
}
// một tiếng trong gợi ý trùng một tiếng bị cấm: gõ có dấu thì so đúng dấu (“thú” ≠ “thủ”),
// gõ không dấu thì so theo dạng bỏ dấu (“buoc” = “bước”)
// riêng các tiếng dài (≥ 5 chữ cái) của chính từ khóa: bỏ dấu vẫn tính là trùng để chặn kiểu gõ sai dấu cố ý (“thuât”)
const same = (t, b, key) => t.a === b.a || (t.f === b.f && (t.plain || b.plain || (key && b.f.length >= 5)));
// tìm các cụm bị cấm có trong lời gợi ý (không phân biệt hoa thường; bắt cả viết không dấu,
// viết liền "thuattoan" và đánh vần từng chữ cái "t h u a t")
export function findBanned(text, list) {
  const t = rawTokens(text); if (!t.length) return [];
  // gộp các chữ cái đứng riêng lẻ liên tiếp: "t h u a t" → "thuat"
  const merged = []; let buf = '';
  for (const w of t) { if (w.f.length === 1) buf += w.f; else { if (buf) { merged.push({ a: buf, f: buf, plain: true }); buf = ''; } merged.push(w); } }
  if (buf) merged.push({ a: buf, f: buf, plain: true });
  const has = (seq, b) => { const n = b.r.length; for (let i = 0; i + n <= seq.length; i++) { let ok = true; for (let j = 0; j < n; j++) if (!same(seq[i + j], b.r[j], b.kind !== 'ban')) { ok = false; break; } if (ok) return true; } return false; };
  const plainJoined = t.filter(x => x.plain).map(x => x.f).join('');
  const hits = [];
  for (const b of list) {
    const bj = b.t.join('');
    if (has(t, b) || has(merged, b) || (bj.length >= 5 && b.r.length > 1 && t.some(x => x.plain && x.f.includes(bj))) || (bj.length >= 5 && merged.some(x => x.plain && x.f.includes(bj)))) hits.push(b.text);
  }
  return [...new Set(hits)];
}
export const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

// ---------------- Lọc ngôn từ không phù hợp ----------------
// so khớp có dấu với những từ dễ nhầm khi bỏ dấu, và bỏ dấu với các từ viết tắt
const BAD_EXACT = ['lồn', 'cặc', 'buồi', 'địt', 'đụ', 'đéo', 'đếch', 'đĩ', 'cave', 'óc chó', 'mặt lồn', 'con chó', 'thằng chó', 'đồ chó', 'ngu như', 'mẹ mày', 'bố mày', 'chết mẹ', 'vãi lồn', 'cứt', 'đái'];
const BAD_FOLD = ['dm', 'dmm', 'dcm', 'dkm', 'dmcs', 'vl', 'vcl', 'vkl', 'clgt', 'cmm', 'cmn', 'dit', 'loz', 'lozz', 'fuck', 'fck', 'shit', 'bitch', 'dume', 'duma', 'dmay', 'ditme', 'occho', 'oc cho'];
export function hasBadWords(s) {
  const low = ' ' + String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  if (BAD_EXACT.some(w => low.includes(' ' + w + ' '))) return true;
  const f = ' ' + fold(s) + ' ';
  return BAD_FOLD.some(w => f.includes(' ' + w + ' ')) || /(^| )(d|đ)\s*m\s*(m|c)?( |$)/.test(f);
}

// ---------------- So khớp đáp án ----------------
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// 'exact' | 'typo' (sai một ký tự với từ dài) | 'close' (chứa đúng từ khóa nhưng thêm chữ) | null
export function matchGuess(guess, d) {
  const g = tokens(guess).join(' '); if (!g) return null;
  const answers = [d.word, ...(d.alts || [])].map(a => tokens(a).join(' ')).filter(Boolean);
  if (answers.includes(g)) return 'exact';
  const gj = g.replace(/ /g, '');
  for (const a of answers) { const aj = a.replace(/ /g, ''); if (aj === gj) return 'exact'; if (aj.length >= 6 && lev(aj, gj) <= 1) return 'typo'; }
  for (const a of answers) if ((' ' + g + ' ').includes(' ' + a + ' ') && a.length >= 3) return 'close';
  return null;
}
// điểm đoán đúng theo số lần thử
export const ATTEMPT_FACTOR = [1, 0.7, 0.5];
export const speedBonus = (points, leftRatio) => Math.round(points * 0.2 * clamp(leftRatio, 0, 1));

// ---------------- Nhân vật học sinh và huy hiệu ----------------
export const AVATARS = {
  bunny: { name: 'Thỏ Bông', color: '#ffb3d1' }, bear: { name: 'Gấu Mật', color: '#c98a52' }, cat: { name: 'Mèo Mây', color: '#ffcf6b' },
  pup: { name: 'Cún Nhí', color: '#f4e1c1' }, frog: { name: 'Ếch Xanh', color: '#7ad96b' }, chick: { name: 'Gà Con', color: '#ffe14d' },
  panda: { name: 'Gấu Trúc', color: '#f5f5f5' }, fox: { name: 'Cáo Lửa', color: '#ff8a3d' },
};
export const AVATAR_KEYS = Object.keys(AVATARS);
// huy hiệu nhận được khi gợi ý hoặc đoán đúng
export const ITEMS = {
  card: { name: 'Thẻ bí mật' }, headset: { name: 'Tai nghe gameshow' }, lens: { name: 'Kính suy luận' },
  pen: { name: 'Bút diễn đạt' }, mic: { name: 'Micro vàng' }, crown: { name: 'Vương miện hiểu ý' },
};
export const ITEM_ORDER = ['card', 'headset', 'lens', 'pen', 'mic', 'crown'];

// ---------------- Tiện ích ----------------
export function hashSeed(...xs) { let h = 2166136261; for (const x of xs) { const s = String(x); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffled(arr, r) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// bỏ đánh dấu (công thức, mã, chữ đậm) để MC đọc thành tiếng
export function speakable(s) {
  return String(s || '').replace(/```[a-z]*\n?|`|\*\*/g, '').replace(/\$([^$]+)\$/g, '$1').replace(/\s+/g, ' ').trim();
}
// che từ khóa trong một đoạn văn (dùng cho gợi ý tự động khi tự học)
export function maskKeyword(text, d) {
  let s = String(text || '');
  for (const w of [d.word, ...(d.alts || [])].filter(Boolean).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); s = s.replace(re, '▢▢▢');
  }
  return s;
}

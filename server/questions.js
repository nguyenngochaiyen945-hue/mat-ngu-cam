// Định nghĩa, kiểm tra, ẩn đáp án và chấm điểm: thẻ từ khóa của Mật Ngữ Cấm và các dạng câu hỏi dùng để tạo thẻ
'use strict';
const crypto = require('crypto');
const T = require('../public/js/shared/taboo.mjs');

// Khóa bí mật để mã hóa phương án trả lời; lưu trong thư mục dữ liệu để khởi động lại máy chủ không làm hỏng phiên tự học
function loadSecret() {
  if (process.env.TOKEN_SECRET) return process.env.TOKEN_SECRET;
  const fs = require('fs'); const path = require('path');
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data'); const file = path.join(dir, '.token-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { }
  const s = crypto.randomBytes(24).toString('hex');
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, s, { mode: 0o600 }); } catch { }
  return s;
}
const SECRET = loadSecret();

const TYPES = {
  keyword: 'Thẻ từ khóa (Mật Ngữ Cấm)',
  spot: 'Phát hiện và sửa lỗi',
  verify: 'Kiểm chứng bằng bằng chứng',
  single: 'Trắc nghiệm một đáp án',
  multiple: 'Trắc nghiệm nhiều đáp án',
  truefalse: 'Đúng hoặc sai',
  tfgroup: 'Tình huống nhiều nhận định Đ/S',
  short: 'Trả lời ngắn',
  fill: 'Điền khuyết',
  match: 'Nối cặp',
  dragdrop: 'Kéo thả phân loại',
  order: 'Sắp xếp thứ tự',
  hotspot: 'Chọn vị trí trên hình',
  media: 'Câu hỏi âm thanh / video',
  essay: 'Tự luận',
};
const LEVELS = { 1: 'Nhận biết', 2: 'Thông hiểu', 3: 'Vận dụng' };

const str = (v, max = 5000) => (v == null ? '' : String(v)).slice(0, max);
const clampInt = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

function normMedia(m) {
  if (!m || !m.url) return null;
  const type = ['image', 'audio', 'video'].includes(m.type) ? m.type : 'image';
  const url = str(m.url, 1000);
  if (!/^(\/uploads\/|\/mau\/|https?:\/\/)/.test(url)) return null; // /mau/: tệp mẫu đi kèm phần mềm
  return { type, url };
}

// Phân tích chỗ trống trong câu điền khuyết: "Thủ đô là [Hà Nội|Ha Noi]."
function parseBlanks(text) {
  const blanks = [];
  const display = text.replace(/\[([^\[\]]+)\]/g, (_, inner) => {
    blanks.push(inner.split('|').map(s => s.trim()).filter(Boolean));
    return `{{${blanks.length - 1}}}`;
  });
  return { display, blanks };
}

// Chuẩn hoá dữ liệu câu hỏi do giáo viên gửi lên. Ném lỗi tiếng Việt nếu sai.
function normalizeQuestion(input) {
  const type = input.type;
  if (!TYPES[type]) throw new Error('Dạng câu hỏi không hợp lệ');
  const d = input.data || {};
  const out = {
    type,
    level: clampInt(input.level, 1, 3, 1),
    points: clampInt(input.points, 0, 10000, 100),
    time_limit: clampInt(input.time_limit, 5, 3600, 30),
  };
  const data = {
    text: str(d.text, 10000),
    media: normMedia(d.media),
    explanation: str(d.explanation, 10000),
    partial: d.partial !== false,
    shuffle: d.shuffle !== false,
  };
  if (type === 'keyword' && !data.text.trim()) data.text = str(d.word, 200);
  if (!data.text.trim() && type !== 'fill') throw new Error('Nội dung câu hỏi không được để trống');
  const opts = (arr) => (Array.isArray(arr) ? arr : []).map(o => ({
    text: str(typeof o === 'string' ? o : o.text, 2000),
    image: typeof o === 'object' && o && o.image ? str(o.image, 1000) : '',
  })).filter(o => o.text.trim() || o.image);

  switch (type) {
    case 'keyword': {
      const list = (v, n, m) => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[\n;|]+/)).map(x => str(x, m).trim()).filter(Boolean))].slice(0, n);
      data.word = str(d.word, 120).trim();
      if (!data.word) throw new Error('Thẻ từ khóa: cần nhập từ khóa bí mật');
      if (!T.tokens(data.word).length) throw new Error('Thẻ từ khóa: từ khóa phải có chữ hoặc số');
      data.alts = list(d.alts, 8, 120).filter(a => T.fold(a) !== T.fold(data.word));
      data.banned = list(d.banned, 10, 80);
      data.hint = str(d.hint, 400).trim();
      data.code = str(d.code, 4000).replace(/\s+$/, '');
      data.mode = T.MODES[d.mode] ? d.mode : '';
      if (data.mode && !T.cardFits(data, data.mode)) throw new Error(`Thẻ từ khóa: chế độ “${T.MODES[data.mode].name}” cần ${T.MODES[data.mode].needs === 'code' ? 'đoạn mã' : 'hình ảnh'}`);
      data.text = data.word;
      break;
    }
    case 'single': case 'media': {
      data.options = opts(d.options);
      if (data.options.length < 2) throw new Error('Cần ít nhất 2 phương án');
      data.correct = clampInt(d.correct, 0, data.options.length - 1, 0);
      if (type === 'media' && (!data.media || data.media.type === 'image')) throw new Error('Câu hỏi âm thanh/video cần tệp âm thanh hoặc video');
      break;
    }
    case 'multiple': {
      data.options = opts(d.options);
      if (data.options.length < 2) throw new Error('Cần ít nhất 2 phương án');
      data.correct = [...new Set((d.correct || []).map(Number).filter(i => i >= 0 && i < data.options.length))].sort();
      if (!data.correct.length) throw new Error('Chọn ít nhất một đáp án đúng');
      break;
    }
    case 'truefalse': data.correct = d.correct === true || d.correct === 'true'; break;
    case 'tfgroup': {
      data.statements = (d.statements || []).map(s => ({ text: str(s.text, 2000), correct: !!s.correct })).filter(s => s.text.trim());
      if (data.statements.length < 1) throw new Error('Cần ít nhất 1 nhận định');
      break;
    }
    case 'short': {
      data.accepted = (d.accepted || []).map(s => str(s, 500).trim()).filter(Boolean);
      if (!data.accepted.length) throw new Error('Cần ít nhất một đáp án chấp nhận');
      data.caseSensitive = !!d.caseSensitive;
      break;
    }
    case 'fill': {
      const { blanks } = parseBlanks(data.text);
      if (!blanks.length) throw new Error('Điền khuyết: đặt đáp án trong ngoặc vuông, ví dụ [Hà Nội|Ha Noi]');
      data.caseSensitive = !!d.caseSensitive;
      break;
    }
    case 'match': {
      data.pairs = (d.pairs || []).map(p => ({ left: str(p.left, 1000), right: str(p.right, 1000) })).filter(p => p.left.trim() && p.right.trim());
      if (data.pairs.length < 2) throw new Error('Cần ít nhất 2 cặp');
      break;
    }
    case 'dragdrop': {
      data.categories = (d.categories || []).map(c => str(c, 200)).filter(c => c.trim());
      if (data.categories.length < 2) throw new Error('Cần ít nhất 2 nhóm');
      data.items = (d.items || []).map(it => ({ text: str(it.text, 500), cat: clampInt(it.cat, 0, data.categories.length - 1, 0) })).filter(it => it.text.trim());
      if (data.items.length < 2) throw new Error('Cần ít nhất 2 mục để kéo thả');
      break;
    }
    case 'order': {
      data.items = (d.items || []).map(s => str(typeof s === 'string' ? s : s.text, 1000)).filter(s => s.trim());
      if (data.items.length < 2) throw new Error('Cần ít nhất 2 mục để sắp xếp');
      break;
    }
    case 'hotspot': {
      if (!data.media || data.media.type !== 'image') throw new Error('Câu hỏi vị trí cần một hình ảnh');
      data.regions = (d.regions || []).map(r => ({
        x: Math.min(100, Math.max(0, +r.x || 0)), y: Math.min(100, Math.max(0, +r.y || 0)), r: Math.min(50, Math.max(1, +r.r || 6)),
      }));
      if (!data.regions.length) throw new Error('Đánh dấu ít nhất một vùng đúng trên hình');
      data.aspect = Math.min(5, Math.max(0.2, +d.aspect || 0.75));
      break;
    }
    case 'spot': {
      const p = parseSpot(data.text);
      if (!p.errors.length) throw new Error('Phát hiện lỗi: đánh dấu chỗ sai bằng [[cụm sai => cụm đúng]], ví dụ: Python dùng hàm [[input() => print()]] để hiển thị');
      if (p.errors.length > 6) throw new Error('Mỗi bản tin tối đa 6 lỗi');
      if (p.errors.some(e => !e.wrong.trim() || !e.right.length)) throw new Error('Mỗi lỗi cần cả cụm sai và cụm đúng');
      data.code = !!d.code; data.typing = !!d.typing; data.caseSensitive = !!d.caseSensitive;
      data.distractors = (Array.isArray(d.distractors) ? d.distractors : []).map(x => str(x, 300).trim()).filter(Boolean).slice(0, 8);
      data.headline = str(d.headline, 300);
      break;
    }
    case 'verify': {
      data.verdict = d.verdict === true || d.verdict === 'true';
      data.evidence = (Array.isArray(d.evidence) ? d.evidence : []).map(e => ({ text: str(e && e.text, 1000).trim(), good: !!(e && e.good) })).filter(e => e.text).slice(0, 8);
      if (data.evidence.length < 2) throw new Error('Kiểm chứng: cần ít nhất 2 bằng chứng để học sinh lựa chọn');
      if (!data.evidence.some(e => e.good)) throw new Error('Kiểm chứng: đánh dấu ít nhất một bằng chứng đúng');
      break;
    }
    case 'essay': {
      data.rubric = str(d.rubric, 5000);
      data.maxWords = clampInt(d.maxWords, 0, 5000, 0);
      break;
    }
  }
  out.data = data;
  return out;
}

// Phát hiện lỗi: "Python dùng hàm [[input() => print()|print]] để hiển thị".
// Văn bản được tách thành các từ (giữ khoảng trắng / xuống dòng) để học sinh chạm; mỗi lỗi ứng với một dải từ.
function parseSpot(text) {
  const errors = []; let shown = '';
  const re = /\[\[([\s\S]*?)=>([\s\S]*?)\]\]/g; let last = 0, m;
  const spans = [];
  while ((m = re.exec(text))) {
    shown += text.slice(last, m.index);
    const wrong = m[1].trim(); const right = m[2].split('|').map(x => x.trim()).filter(Boolean);
    spans.push({ from: shown.length, to: shown.length + wrong.length });
    errors.push({ wrong, right });
    shown += wrong; last = m.index + m[0].length;
  }
  shown += text.slice(last);
  // tách từ: mỗi token là chuỗi không chứa khoảng trắng; khoảng trắng giữ nguyên để hiển thị
  const tokens = []; const wre = /\S+/g; let w;
  while ((w = wre.exec(shown))) tokens.push({ text: w[0], at: w.index, end: w.index + w[0].length, err: -1 });
  tokens.forEach(t => { spans.forEach((sp, k) => { if (t.at < sp.to && t.end > sp.from) t.err = k; }); });
  const corrected = text.replace(re, (_, a, b) => b.split('|')[0].trim());
  return { shown, tokens, errors, corrected };
}
// Bản tin hiển thị cho học sinh: các từ (id ẩn) + khoảng trắng giữa chúng
function spotView(d, qkey) {
  const p = parseSpot(d.text);
  const parts = []; let pos = 0;
  p.tokens.forEach((t, i) => { if (t.at > pos) parts.push({ s: p.shown.slice(pos, t.at) }); parts.push({ id: tok(qkey, 'W', i), w: t.text }); pos = t.end; });
  if (pos < p.shown.length) parts.push({ s: p.shown.slice(pos) });
  const fixes = [...p.errors.map(e => e.right[0]), ...(d.distractors || [])];
  return { parts, errorCount: p.errors.length, fixes: seededShuffle(fixes.map((f, i) => ({ id: tok(qkey, 'F', i), text: f })), qkey + 'F') };
}

// ---------- token ẩn thứ tự (HMAC) để không lộ đáp án ----------
function tok(qkey, kind, i) {
  return crypto.createHmac('sha256', SECRET).update(`${qkey}:${kind}:${i}`).digest('base64url').slice(0, 10);
}
function seededShuffle(arr, seed) {
  const a = arr.slice();
  let h = crypto.createHash('sha256').update(String(seed)).digest();
  let k = 0;
  for (let i = a.length - 1; i > 0; i--) {
    if (k + 4 > h.length) { h = crypto.createHash('sha256').update(h).digest(); k = 0; }
    const j = h.readUInt32BE(k) % (i + 1); k += 4;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Phiên bản câu hỏi gửi tới thiết bị học sinh: KHÔNG chứa đáp án đúng.
// qkey: khóa duy nhất cho câu hỏi trong phiên (vd "ROOM:12:3")
function sanitize(q, qkey) {
  const d = q.data;
  const base = { type: q.type, level: q.level, points: q.points, time_limit: q.time_limit, text: d.text, media: d.media };
  const order = (n, kind) => {
    const idx = [...Array(n).keys()];
    return (d.shuffle === false && kind === 'opt') ? idx : seededShuffle(idx, qkey + kind);
  };
  switch (q.type) {
    case 'single': case 'multiple': case 'media':
      base.options = order(d.options.length, 'opt').map(i => ({ id: tok(qkey, 'opt', i), text: d.options[i].text, image: d.options[i].image }));
      if (q.type === 'multiple') base.selectCount = d.correct.length;
      break;
    case 'truefalse': break;
    case 'tfgroup': base.statements = d.statements.map(s => s.text); break;
    case 'short': break;
    case 'fill': { const p = parseBlanks(d.text); base.text = p.display; base.blankCount = p.blanks.length; break; }
    case 'match':
      base.lefts = d.pairs.map((p, i) => ({ id: tok(qkey, 'L', i), text: p.left }));
      base.rights = order(d.pairs.length, 'R').map(i => ({ id: tok(qkey, 'R', i), text: d.pairs[i].right }));
      break;
    case 'dragdrop':
      base.categories = d.categories;
      base.items = order(d.items.length, 'I').map(i => ({ id: tok(qkey, 'I', i), text: d.items[i].text }));
      break;
    case 'order':
      base.items = order(d.items.length, 'O').map(i => ({ id: tok(qkey, 'O', i), text: d.items[i] }));
      break;
    case 'hotspot': base.aspect = d.aspect; break;
    case 'essay': base.maxWords = d.maxWords; break;
    case 'spot': { const v = spotView(d, qkey); base.text = d.headline || ''; base.parts = v.parts; base.errorCount = v.errorCount; base.code = !!d.code; base.typing = !!d.typing; if (!d.typing) base.fixes = v.fixes; break; }
    case 'verify': base.evidence = order(d.evidence.length, 'E').map(i => ({ id: tok(qkey, 'E', i), text: d.evidence[i].text })); base.goodCount = d.evidence.filter(e => e.good).length; break;
  }
  return base;
}

function normText(s, cs) {
  let t = String(s == null ? '' : s).normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!cs) t = t.toLowerCase();
  if (/^-?\d+([.,]\d+)?$/.test(t)) t = String(parseFloat(t.replace(',', '.')));
  return t;
}

// Chấm điểm. Trả về { ratio (0..1), correct (đúng hoàn toàn), needsGrading, detail }
function grade(q, qkey, ans) {
  const d = q.data;
  let ratio = 0; let needsGrading = false;
  try {
    switch (q.type) {
      case 'single': case 'media': {
        ratio = ans === tok(qkey, 'opt', d.correct) ? 1 : 0; break;
      }
      case 'multiple': {
        const picked = new Set(Array.isArray(ans) ? ans.map(String) : []);
        let good = 0, bad = 0;
        d.options.forEach((_, i) => {
          const t = tok(qkey, 'opt', i);
          if (picked.has(t)) { if (d.correct.includes(i)) good++; else bad++; }
        });
        ratio = Math.max(0, (good - bad) / d.correct.length);
        break;
      }
      case 'truefalse': ratio = (ans === true || ans === 'true') === d.correct ? 1 : 0; break;
      case 'tfgroup': {
        const arr = Array.isArray(ans) ? ans : [];
        const ok = d.statements.filter((s, i) => arr[i] === s.correct).length;
        ratio = ok / d.statements.length; break;
      }
      case 'keyword': { const m = T.matchGuess(ans, d); ratio = m && m !== 'close' ? 1 : 0; break; }
      case 'short': {
        const a = normText(ans, d.caseSensitive);
        ratio = a && d.accepted.some(x => normText(x, d.caseSensitive) === a) ? 1 : 0; break;
      }
      case 'fill': {
        const { blanks } = parseBlanks(d.text);
        const arr = Array.isArray(ans) ? ans : [];
        const ok = blanks.filter((acc, i) => { const a = normText(arr[i], d.caseSensitive); return a && acc.some(x => normText(x, d.caseSensitive) === a); }).length;
        ratio = ok / blanks.length; break;
      }
      case 'match': {
        const map = ans && typeof ans === 'object' ? ans : {};
        const ok = d.pairs.filter((_, i) => map[tok(qkey, 'L', i)] === tok(qkey, 'R', i)).length;
        ratio = ok / d.pairs.length; break;
      }
      case 'dragdrop': {
        const map = ans && typeof ans === 'object' ? ans : {};
        const ok = d.items.filter((it, i) => Number(map[tok(qkey, 'I', i)]) === it.cat).length;
        ratio = ok / d.items.length; break;
      }
      case 'order': {
        const arr = Array.isArray(ans) ? ans : [];
        const ok = d.items.filter((_, i) => arr[i] === tok(qkey, 'O', i)).length;
        ratio = ok / d.items.length; break;
      }
      case 'hotspot': {
        const x = +ans?.x, y = +ans?.y;
        if (Number.isFinite(x) && Number.isFinite(y)) {
          ratio = d.regions.some(r => Math.hypot(x - r.x, (y - r.y) * d.aspect) <= r.r) ? 1 : 0;
        }
        break;
      }
      case 'spot': {
        // ans: [{ w: id từ đã chạm, f: id cụm sửa | t: văn bản gõ }]; mỗi lỗi: tìm đúng chỗ 1/2, sửa đúng 1/2; đánh dấu nhầm trừ 1/4
        const p = parseSpot(d.text); const marks = Array.isArray(ans) ? ans.slice(0, 12) : [];
        const wIdx = new Map(p.tokens.map((t, i) => [tok(qkey, 'W', i), i]));
        const fixIdx = new Map(p.errors.map((e, i) => [tok(qkey, 'F', i), i]));
        const found = new Map(); let falseMarks = 0;
        for (const m of marks) {
          const wi = wIdx.get(m && m.w); if (wi == null) { falseMarks++; continue; }
          const k = p.tokens[wi].err; if (k < 0) { falseMarks++; continue; }
          let fixed = false;
          if (d.typing) { const a = normText(m.t, d.caseSensitive); fixed = !!a && p.errors[k].right.some(x => normText(x, d.caseSensitive) === a); }
          else fixed = fixIdx.get(m.f) === k;
          found.set(k, Math.max(found.get(k) || 0, fixed ? 1 : 0.5));
        }
        const got = [...found.values()].reduce((a, b) => a + b, 0);
        ratio = Math.max(0, (got - falseMarks * 0.25) / p.errors.length); ratio = Math.min(1, ratio);
        break;
      }
      case 'verify': {
        const v = ans && typeof ans === 'object' ? ans : {};
        const verdictOk = (v.verdict === true || v.verdict === 'true') === d.verdict;
        const picked = new Set(Array.isArray(v.evidence) ? v.evidence.map(String) : []);
        let good = 0, bad = 0; const nGood = d.evidence.filter(e => e.good).length;
        d.evidence.forEach((e, i) => { if (picked.has(tok(qkey, 'E', i))) { if (e.good) good++; else bad++; } });
        ratio = (verdictOk ? 0.5 : 0) + 0.5 * Math.max(0, (good - bad) / nGood);
        break;
      }
      case 'essay': needsGrading = true; ratio = 0; break;
    }
  } catch { ratio = 0; }
  if (!needsGrading && d.partial === false && ratio < 1) ratio = 0;
  ratio = Math.round(ratio * 1000) / 1000;
  return { ratio, correct: ratio >= 0.999, needsGrading };
}

// Thông tin đáp án đúng, chỉ gửi đi khi công bố
function reveal(q, qkey) {
  const d = q.data;
  const r = { type: q.type, explanation: d.explanation };
  switch (q.type) {
    case 'keyword': r.correct = [d.word, ...d.alts]; break;
    case 'single': case 'media': r.correct = [tok(qkey, 'opt', d.correct)]; break;
    case 'multiple': r.correct = d.correct.map(i => tok(qkey, 'opt', i)); break;
    case 'truefalse': r.correct = d.correct; break;
    case 'tfgroup': r.correct = d.statements.map(s => s.correct); break;
    case 'short': r.correct = d.accepted; break;
    case 'fill': r.correct = parseBlanks(d.text).blanks; break;
    case 'match': r.correct = d.pairs.map((_, i) => [tok(qkey, 'L', i), tok(qkey, 'R', i)]); r.pairs = d.pairs; break;
    case 'dragdrop': r.correct = Object.fromEntries(d.items.map((it, i) => [tok(qkey, 'I', i), it.cat])); break;
    case 'order': r.correct = d.items.map((_, i) => tok(qkey, 'O', i)); r.items = d.items; break;
    case 'hotspot': r.correct = d.regions; break;
    case 'essay': r.correct = d.rubric; break;
    case 'spot': { const p = parseSpot(d.text); r.correct = p.errors.map((e, k) => ({ words: p.tokens.map((t, i) => t.err === k ? tok(qkey, 'W', i) : null).filter(Boolean), fix: tok(qkey, 'F', k), wrong: e.wrong, right: e.right[0] })); r.corrected = p.corrected; break; }
    case 'verify': r.correct = { verdict: d.verdict, evidence: d.evidence.map((e, i) => e.good ? tok(qkey, 'E', i) : null).filter(Boolean) }; break;
  }
  return r;
}

// Văn bản đáp án đúng (dùng cho báo cáo)
// forStudent: phương án đã bị xáo trộn trên máy học sinh nên không ghi chữ cái A/B/C, chỉ ghi nội dung
function answerText(q, forStudent = false) {
  const d = q.data;
  const L = i => String.fromCharCode(65 + i);
  switch (q.type) {
    case 'keyword': return d.word + (d.alts && d.alts.length && !forStudent ? ` (${d.alts.join(', ')})` : '');
    case 'single': case 'media': return forStudent ? d.options[d.correct].text : `${L(d.correct)}. ${d.options[d.correct].text}`;
    case 'multiple': return forStudent ? d.correct.map(i => d.options[i].text).join('; ') : d.correct.map(i => L(i)).join(', ');
    case 'truefalse': return d.correct ? 'Đúng' : 'Sai';
    case 'tfgroup': return d.statements.map((s, i) => `${String.fromCharCode(97 + i)}) ${s.correct ? 'Đ' : 'S'}`).join('; ');
    case 'short': return d.accepted.join(' | ');
    case 'fill': return parseBlanks(d.text).blanks.map(b => b[0]).join('; ');
    case 'match': return d.pairs.map(p => `${p.left} – ${p.right}`).join('; ');
    case 'dragdrop': return d.items.map(it => `${it.text} → ${d.categories[it.cat]}`).join('; ');
    case 'order': return d.items.join(' → ');
    case 'hotspot': return `${d.regions.length} vùng trên hình`;
    case 'essay': return d.rubric || '(giáo viên chấm)';
    case 'spot': return parseSpot(d.text).errors.map(e => `“${e.wrong}” → “${e.right[0]}”`).join('; ');
    case 'verify': return `${d.verdict ? 'ĐÚNG' : 'SAI'} – bằng chứng: ${d.evidence.filter(e => e.good).map(e => e.text).join(' / ')}`;
  }
  return '';
}

// Chuyển câu trả lời của học sinh thành văn bản dễ đọc cho báo cáo
function describeAnswer(q, qkey, ans) {
  const d = q.data;
  if (ans == null) return '(không trả lời)';
  const L = i => String.fromCharCode(65 + i);
  const idxOf = (kind, n, t) => [...Array(n).keys()].find(i => tok(qkey, kind, i) === t);
  try {
    switch (q.type) {
      case 'single': case 'media': { const i = idxOf('opt', d.options.length, ans); return i == null ? '?' : `${L(i)}. ${d.options[i].text}`; }
      case 'multiple': return (ans || []).map(t => idxOf('opt', d.options.length, t)).filter(i => i != null).sort().map(L).join(', ');
      case 'truefalse': return ans === true ? 'Đúng' : 'Sai';
      case 'tfgroup': return (ans || []).map((v, i) => `${String.fromCharCode(97 + i)}) ${v === true ? 'Đ' : v === false ? 'S' : '-'}`).join('; ');
      case 'short': return String(ans);
      case 'fill': return (ans || []).join('; ');
      case 'match': return d.pairs.map((p, i) => { const r = idxOf('R', d.pairs.length, ans[tok(qkey, 'L', i)]); return `${p.left} – ${r == null ? '?' : d.pairs[r].right}`; }).join('; ');
      case 'dragdrop': return d.items.map((it, i) => `${it.text} → ${d.categories[ans[tok(qkey, 'I', i)]] ?? '?'}`).join('; ');
      case 'order': return (ans || []).map(t => { const i = idxOf('O', d.items.length, t); return i == null ? '?' : d.items[i]; }).join(' → ');
      case 'hotspot': return `(${Math.round(ans.x)}%, ${Math.round(ans.y)}%)`;
      case 'essay': return String(ans);
      case 'spot': {
        const p = parseSpot(d.text); const wIdx = new Map(p.tokens.map((t, i) => [tok(qkey, 'W', i), i])); const fixes = [...p.errors.map(e => e.right[0]), ...(d.distractors || [])];
        return (ans || []).map(m => { const wi = wIdx.get(m.w); const f = d.typing ? m.t : fixes[fixes.findIndex((_, i) => tok(qkey, 'F', i) === m.f)]; return `“${wi == null ? '?' : p.tokens[wi].text}” → “${f || '?'}”`; }).join('; ') || '(không đánh dấu)';
      }
      case 'verify': return `${ans.verdict === true ? 'Đúng' : ans.verdict === false ? 'Sai' : '?'}; bằng chứng: ${(ans.evidence || []).map(t => { const i = d.evidence.findIndex((_, k) => tok(qkey, 'E', k) === t); return i < 0 ? '?' : d.evidence[i].text; }).join(' / ') || '(không chọn)'}`;
    }
  } catch { /* ignore */ }
  return JSON.stringify(ans);
}

// Tạo thẻ từ khóa nháp từ câu trắc nghiệm / đúng sai / trả lời ngắn – giáo viên xem, sửa rồi mới lưu
const DRAFT_STOP = new Set(['nao', 'gi', 'la', 'cua', 'cac', 'nhung', 'mot', 'co', 'khong', 'duoc', 'trong', 'cho', 'voi', 'de', 'khi', 'thi', 'va', 'hay', 'dung', 'sai', 'sau', 'day', 'nay', 'do', 'em', 'ban', 'cau', 'hoi', 'chon', 'dap', 'an', 'nhat', 'nhieu', 'it', 'bao', 'ra', 'vao', 'len', 'the', 'cung', 'nhu', 'tren', 'duoi', 'cai', 'con', 'theo']);
function cardDraft(q) {
  const d = q.data || {}; let word = '', alts = [];
  if (q.type === 'single' || q.type === 'media') word = (d.options[d.correct] || {}).text || '';
  else if (q.type === 'short') { word = d.accepted[0] || ''; alts = d.accepted.slice(1); }
  else if (q.type === 'multiple') word = (d.options[d.correct[0]] || {}).text || '';
  else if (q.type === 'truefalse') word = '';
  else return null;
  word = String(word).replace(/[*`$]/g, '').trim().slice(0, 120);
  // từ cấm gợi ý: các cụm hai tiếng có nghĩa trong câu hỏi (tiếng Việt chủ yếu là từ ghép), bỏ từ phổ biến và chính từ khóa
  const inKey = new Set(T.tokens(word));
  const ws = String(d.text || '').replace(/[*`$]/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean); const fs = ws.map(w => T.fold(w));
  const ok = (i) => fs[i] && fs[i].length >= 2 && !DRAFT_STOP.has(fs[i]) && !/^\d+$/.test(fs[i]);
  const seen = new Set(); const used = new Set(); const banned = [];
  for (let i = 0; i + 1 < ws.length; i++) {
    if (!ok(i) || !ok(i + 1) || (inKey.has(fs[i]) && inKey.has(fs[i + 1]))) continue;
    const k = fs[i] + ' ' + fs[i + 1]; if (seen.has(k)) continue; seen.add(k); used.add(i); used.add(i + 1); banned.push((ws[i] + ' ' + ws[i + 1]).toLowerCase()); i++;
  }
  ws.forEach((w, i) => { if (!used.has(i) && ok(i) && fs[i].length >= 4 && !inKey.has(fs[i]) && !seen.has(fs[i])) { seen.add(fs[i]); banned.push(w.toLowerCase()); } });
  return { type: 'keyword', level: q.level, points: q.points, time_limit: 60,
    data: { word, alts, banned: banned.slice(0, 4), hint: T.maskKeyword(String(d.text || '').replace(/[*`]/g, ''), { word, alts }).slice(0, 400),
      explanation: d.explanation || (q.type === 'truefalse' ? `${d.text} – ${d.correct ? 'Đúng' : 'Sai'}` : ''), media: d.media || null, mode: '', code: '' },
    source: { id: q.id, type: q.type, text: String(d.text || '').slice(0, 300) }, needsWord: !word };
}

module.exports = { cardDraft, TYPES, LEVELS, normalizeQuestion, sanitize, grade, reveal, answerText, describeAnswer, parseBlanks, parseSpot, tok };

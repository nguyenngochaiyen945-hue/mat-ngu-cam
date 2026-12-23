// Nhập thẻ từ khóa hàng loạt từ Excel / CSV / văn bản dán từ Word, và tạo tệp Excel mẫu.
// Câu trắc nghiệm / đúng sai / trả lời ngắn được chuyển thành THẺ NHÁP để giáo viên xem, sửa rồi mới lưu.
'use strict';
const XLSX = require('xlsx');
const { normalizeQuestion, cardDraft } = require('./questions');
const T = require('../public/js/shared/taboo.mjs');

const TYPE_ALIASES = {
  keyword: ['thẻ từ khóa', 'the tu khoa', 'từ khóa', 'tu khoa', 'keyword', 'thẻ'],
  spotcode: ['sửa mã', 'sua ma', 'mã lỗi', 'ma loi', 'lập trình lỗi', 'sửa lỗi mã', 'code'],
  spot: ['phát hiện lỗi', 'phat hien loi', 'sửa lỗi', 'sua loi', 'spot', 'bản tin sai', 'tìm lỗi'],
  verify: ['kiểm chứng', 'kiem chung', 'verify', 'bằng chứng', 'xác minh'],
  single: ['một đáp án', 'mot dap an', 'single', 'trắc nghiệm', 'trac nghiem', 'tn1', '1 đáp án'],
  multiple: ['nhiều đáp án', 'nhieu dap an', 'multiple', 'tn nhiều', 'nhiều lựa chọn'],
  truefalse: ['đúng/sai', 'đúng sai', 'dung/sai', 'dung sai', 'truefalse', 'đ/s'],
  tfgroup: ['tình huống đ/s', 'tình huống', 'tinh huong', 'tfgroup', 'nhiều nhận định', 'đúng sai nhiều ý'],
  short: ['trả lời ngắn', 'tra loi ngan', 'short', 'ngắn'],
  fill: ['điền khuyết', 'dien khuyet', 'fill', 'điền từ'],
  match: ['nối cặp', 'noi cap', 'match', 'ghép nối', 'nối'],
  dragdrop: ['kéo thả', 'keo tha', 'dragdrop', 'phân loại'],
  order: ['sắp xếp', 'sap xep', 'order', 'thứ tự'],
  hotspot: ['vị trí trên hình', 'vi tri tren hinh', 'hotspot', 'chọn vị trí'],
  media: ['âm thanh/video', 'am thanh/video', 'media', 'âm thanh', 'video'],
  essay: ['tự luận', 'tu luan', 'essay'],
};
function parseType(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return 'single';
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (k === t || arr.includes(t)) return k;
  for (const [k, arr] of Object.entries(TYPE_ALIASES)) if (arr.some(a => t.includes(a))) return k;
  return null;
}
function parseLevel(s) {
  const t = String(s || '').trim().toLowerCase();
  if (/^3|vận dụng|van dung|vd/.test(t)) return 3;
  if (/^2|thông hiểu|thong hieu|th/.test(t)) return 2;
  return 1;
}
const letterIdx = (s) => {
  const t = String(s).trim().toUpperCase();
  if (/^[A-H]$/.test(t)) return t.charCodeAt(0) - 65;
  const n = parseInt(t, 10); return Number.isFinite(n) ? n - 1 : -1;
};
const isTrue = (s) => /^(đ|d|đúng|dung|true|t|1|x|yes|có)$/i.test(String(s).trim());
function guessMedia(url) {
  url = String(url || '').trim();
  if (!url) return null;
  const type = /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(url) ? 'audio' : /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : 'image';
  return { type, url };
}

// Chuyển 1 bản ghi (dạng bảng) thành câu hỏi
function rowToQuestion(r) {
  let type = parseType(r.type);
  if (!type) throw new Error(`Không nhận ra dạng câu hỏi "${r.type}"`);
  if (!r.type && /\[\[[\s\S]*=>[\s\S]*\]\]/.test(String(r.text || ''))) type = 'spot';
  const isCode = type === 'spotcode'; if (isCode) type = 'spot';
  const options = (r.options || []).map(o => String(o ?? '').trim()).filter(Boolean);
  const correct = String(r.correct ?? '').trim();
  const data = { text: String(r.text || '').trim(), explanation: String(r.explanation || '').trim(), media: guessMedia(r.media) };
  switch (type) {
    case 'single': case 'media': data.options = options; data.correct = letterIdx(correct); break;
    case 'multiple': data.options = options; data.correct = correct.split(/[,;\s]+/).filter(Boolean).map(letterIdx); break;
    case 'truefalse': data.correct = isTrue(correct); break;
    case 'tfgroup': {
      const vals = correct.split(/[,;\s]+/).filter(Boolean);
      data.statements = options.map((t, i) => ({ text: t.replace(/^[a-h][).]\s*/i, ''), correct: isTrue(vals[i] || 'S') }));
      break;
    }
    case 'short': data.accepted = correct.split('|').map(s => s.trim()).filter(Boolean); break;
    case 'fill': break;
    case 'match': data.pairs = options.map(o => { const [l, ...rest] = o.split(/\s*(?:=>|->|=|\|)\s*/); return { left: l, right: rest.join(' ') }; }); break;
    case 'dragdrop': {
      const cats = [];
      data.items = options.map(o => {
        const [t, c] = o.split(/\s*(?:=>|->|\|)\s*/);
        const cat = (c || '').trim(); let ci = cats.indexOf(cat); if (ci < 0) { cats.push(cat); ci = cats.length - 1; }
        return { text: t, cat: ci };
      });
      data.categories = cats;
      break;
    }
    case 'order': data.items = options; break;
    case 'hotspot': data.regions = correct.split(';').map(p => { const [x, y, rr] = p.split(',').map(Number); return { x, y, r: rr || 8 }; }).filter(p => Number.isFinite(p.x)); data.aspect = 0.75; break;
    case 'essay': data.rubric = correct; break;
    // Phát hiện lỗi: chỗ sai viết [[cụm sai => cụm đúng]] ngay trong nội dung; Phương án A..F = cụm sửa gây nhiễu;
    // Đáp án đúng ghi "gõ" nếu muốn học sinh tự gõ cụm sửa thay vì kéo thả
    case 'spot': data.code = isCode || /```/.test(data.text); data.typing = /^(gõ|go|tự gõ|nhập)$/i.test(correct); data.distractors = options; data.headline = String(r.headline || '').trim(); break;
    // Kiểm chứng: Nội dung = phát biểu; Phương án A..F = bằng chứng; Đáp án đúng: "Đúng; A,C" (kết luận; các bằng chứng đúng)
    case 'verify': {
      const [v, ev = ''] = correct.split(/\s*[;:]\s*/);
      data.verdict = isTrue(v);
      const good = ev.split(/[,\s]+/).filter(Boolean).map(letterIdx);
      data.evidence = options.map((t, i) => ({ text: t.replace(/^\*\s*/, ''), good: good.includes(i) || /^\*/.test(t) }));
      break;
    }
  }
  return normalizeQuestion({ type, level: parseLevel(r.level), points: r.points || 100, time_limit: r.time || (type === 'essay' ? 180 : 30), data });
}

function cell(row, ...names) {
  for (const n of names) {
    const key = Object.keys(row).find(k => k.trim().toLowerCase() === n.toLowerCase());
    if (key && row[key] !== '' && row[key] != null) return row[key];
  }
  return '';
}

const MODE_ALIASES = { taboo: ['cấm từ', 'cam tu', 'taboo'], image: ['hình ảnh', 'hinh anh', 'hình ảnh bí mật', 'image'], three: ['ba từ', 'ba tu', '3 từ', 'ba từ duy nhất'], code: ['lập trình', 'lap trinh', 'bí mật lập trình', 'code', 'mã'], example: ['ví dụ', 'vi du', 'ví dụ thực tế', 'example'], rush: ['siêu tốc', 'sieu toc', 'rush'] };
function parseMode(s) { const t = String(s || '').trim().toLowerCase(); if (!t || /mọi|tất cả|tu do|tự do/.test(t)) return ''; for (const [k, a] of Object.entries(MODE_ALIASES)) if (k === t || a.some(x => t.includes(x))) return k; return ''; }
const splitList = (v) => String(v || '').split(/\s*[;|\n]\s*|\s*,\s*(?=\S)/).map(x => x.trim()).filter(Boolean);
function rowToCard(r) {
  return normalizeQuestion({ type: 'keyword', level: parseLevel(r.level), points: r.points || 100, time_limit: 60,
    data: { word: String(r.word || '').trim(), banned: splitList(r.banned), alts: String(r.alts || '').split(/\s*[;|\n]\s*/).filter(Boolean), explanation: String(r.explanation || '').trim(),
      hint: String(r.hint || '').trim(), code: String(r.code || '').replace(/^```[a-z]*\n?|```$/g, ''), mode: parseMode(r.mode), media: guessMedia(r.media) } });
}
// câu hỏi (trắc nghiệm / đúng sai / trả lời ngắn) → thẻ nháp; giáo viên phải duyệt trước khi lưu
function toDraft(q, label, errors) {
  const d = cardDraft(q);
  if (!d) { errors.push(`${label}: chỉ chuyển được câu trắc nghiệm, đúng/sai hoặc trả lời ngắn thành thẻ từ khóa`); return null; }
  return d;
}
function parseSheetRows(rows) {
  const out = []; const drafts = []; const errors = [];
  rows.forEach((row, i) => {
    const word = cell(row, 'Từ khóa', 'Từ khóa bí mật', 'Tu khoa', 'Keyword');
    const text = cell(row, 'Nội dung câu hỏi', 'Câu hỏi', 'Question', 'Noi dung');
    try {
      if (String(word).trim()) {
        out.push(rowToCard({ word, banned: cell(row, 'Từ cấm', 'Tu cam', 'Banned', 'Từ bị cấm'), alts: cell(row, 'Đáp án tương đương', 'Tương đương', 'Đáp án chấp nhận', 'Alts'),
          explanation: cell(row, 'Giải thích', 'Lời giải', 'Explanation'), mode: cell(row, 'Chế độ', 'Che do', 'Mode'), media: cell(row, 'Hình ảnh (URL)', 'Hình ảnh', 'Media URL', 'Media'),
          code: cell(row, 'Đoạn mã', 'Doan ma', 'Code'), hint: cell(row, 'Gợi ý mẫu', 'Ví dụ thực tế', 'Gợi ý'), level: cell(row, 'Mức độ', 'Level'), points: parseInt(cell(row, 'Điểm', 'Points'), 10) || 100 }));
        return;
      }
      if (!String(text).trim()) return;
      const options = [];
      for (const L of 'ABCDEFGH') { const v = cell(row, `Phương án ${L}`, `Đáp án ${L}`, L, `Option ${L}`); if (v !== '') options.push(v); }
      const q = rowToQuestion({ type: cell(row, 'Dạng câu hỏi', 'Dạng', 'Loại', 'Type'), level: cell(row, 'Mức độ', 'Level'), text, options,
        correct: cell(row, 'Đáp án đúng', 'Đáp án', 'Correct'), explanation: cell(row, 'Giải thích', 'Lời giải', 'Explanation'), points: parseInt(cell(row, 'Điểm', 'Points'), 10) || 100, media: cell(row, 'Media URL', 'Hình ảnh', 'Media') });
      const d = toDraft(q, `Dòng ${i + 2}`, errors); if (d) drafts.push(d);
    } catch (e) { errors.push(`Dòng ${i + 2}: ${e.message}`); }
  });
  return { questions: out, drafts, errors };
}

function parseWorkbook(buffer, filename = '') {
  // CSV (không phải tệp nén ZIP/OLE của Excel) được đọc như văn bản UTF-8 để giữ đúng dấu tiếng Việt
  const isBinary = buffer[0] === 0x50 && buffer[1] === 0x4b || buffer[0] === 0xd0 && buffer[1] === 0xcf;
  const wb = !isBinary || /\.csv$/i.test(filename)
    ? XLSX.read(buffer.toString('utf8').replace(/^\ufeff/, ''), { type: 'string' })
    : XLSX.read(buffer, { type: 'buffer' });
  const out = { questions: [], drafts: [], errors: [] };
  for (const name of wb.SheetNames) {
    if (/hướng dẫn|huong dan|guide/i.test(name)) continue;
    const r = parseSheetRows(XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '' }));
    out.questions.push(...r.questions); out.drafts.push(...r.drafts); out.errors.push(...r.errors.map(e => wb.SheetNames.length > 1 ? `[${name}] ${e}` : e));
  }
  return out;
}

// Tệp Word .docx: giải nén (thư viện xlsx có sẵn bộ đọc ZIP) rồi lấy văn bản theo từng đoạn
function docxToText(buffer) {
  const zip = XLSX.CFB.read(buffer, { type: 'buffer' });
  const i = zip.FullPaths.findIndex(p => /(^|\/)word\/document\.xml$/i.test(p)); const entry = i >= 0 ? zip.FileIndex[i] : null;
  if (!entry) throw new Error('Không đọc được tệp Word (.docx).');
  const xml = Buffer.from(entry.content).toString('utf8');
  const dec = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return xml.split(/<\/w:p>/).map(p => {
    // đáp án được tô đậm/gạch chân trong Word thường dùng để đánh dấu đúng – giữ dấu * nếu đoạn có chữ đậm ở phương án
    let out = ''; const runs = p.match(/<w:r[ >][\s\S]*?<\/w:r>/g) || [];
    for (const r of runs) { if (/<w:tab\/>/.test(r)) out += ' '; if (/<w:br\/>/.test(r)) out += '\n'; const ts = r.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) || []; out += ts.map(t => dec(t.replace(/<[^>]+>/g, ''))).join(''); }
    return out;
  }).join('\n');
}

// Văn bản dán từ Word
function parseQuestionText(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());
  const blocks = []; let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(?:Câu|Cau|Question)\s*(\d+)\s*[:.)\-]?\s*(.*)$/i);
    if (m) { cur = { head: m[2], lines: [] }; blocks.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  const questions = []; const errors = [];
  blocks.forEach((b, bi) => {
    let text = [b.head]; const options = []; let correct = ''; let explanation = ''; let level = ''; let type = ''; let starMarks = [];
    let mode = 'text';
    for (const raw of b.lines) {
      const line = raw.trim();
      if (!line) continue;
      let m;
      if ((m = line.match(/^(?:Đáp án|Dap an|ĐA|Answer)\s*(?:đúng)?\s*[:：]\s*(.*)$/i))) { correct = m[1].trim(); mode = 'x'; continue; }
      if ((m = line.match(/^(?:Giải thích|Lời giải|Hướng dẫn)\s*[:：]\s*(.*)$/i))) { explanation = m[1].trim(); mode = 'exp'; continue; }
      if ((m = line.match(/^(?:Mức độ|Muc do)\s*[:：]\s*(.*)$/i))) { level = m[1]; continue; }
      if ((m = line.match(/^(?:Dạng|Loại)\s*[:：]\s*(.*)$/i))) { type = m[1]; continue; }
      if ((m = line.match(/^(\*)?\s*([A-Ha-h])\s*[.)]\s*(.*)$/))) {
        if (m[1] || /\*$/.test(m[3])) starMarks.push(options.length);
        options.push(m[3].replace(/\s*\*$/, '')); mode = 'opt'; continue;
      }
      if (mode === 'exp') explanation += '\n' + line;
      else if (mode === 'opt' && options.length) options[options.length - 1] += ' ' + line;
      else text.push(line);
    }
    const qtext = text.join('\n').trim();
    if (!correct && starMarks.length) correct = starMarks.map(i => String.fromCharCode(65 + i)).join(',');
    let t = type ? parseType(type) : null;
    if (!t) {
      if (/\[\[[\s\S]*=>[\s\S]*\]\]/.test(qtext)) t = 'spot';
      else if (/\[[^\]]+\]/.test(qtext) && !options.length) t = 'fill';
      else if (options.length && /^[ĐSđsDd](\s*[,;]\s*[ĐSđsDd])+$/.test(correct)) t = 'tfgroup';
      else if (options.length && correct.split(/[,;\s]+/).filter(Boolean).length > 1) t = 'multiple';
      else if (options.length) t = 'single';
      else if (/^(đúng|sai|đ|s|true|false)$/i.test(correct)) t = 'truefalse';
      else if (correct) t = 'short';
      else t = 'essay';
    }
    try { questions.push(rowToQuestion({ type: t, level, text: qtext, options, correct, explanation })); }
    catch (e) { errors.push(`Câu ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors };
}

// Thẻ từ khóa dán từ Word:
//   Thẻ 1: Thuật toán
//   Từ cấm: Bước; Giải quyết; Bài toán; Trình tự
//   Tương đương: giải thuật
//   Giải thích: ...      (tùy chọn thêm: Chế độ, Hình ảnh, Gợi ý mẫu, Mã: rồi các dòng mã ở dưới)
function parseCardText(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());
  const blocks = []; let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*(?:Thẻ|The|Từ khóa|Tu khoa|Card)\s*(\d+)\s*[:.)\-]\s*(.*)$/i);
    if (m) { cur = { word: m[2].trim(), lines: [] }; blocks.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  const questions = []; const errors = [];
  blocks.forEach((b, bi) => {
    const r = { word: b.word }; let key = null; const code = [];
    for (const raw of b.lines) {
      const line = raw.trim(); let m;
      if (key === 'code' && !/^(Từ cấm|Tương đương|Giải thích|Chế độ|Hình ảnh|Gợi ý)/i.test(line)) { if (!/^```/.test(line)) code.push(raw); continue; }
      if (!line) continue;
      if ((m = line.match(/^(?:Từ cấm|Tu cam|Cấm)\s*[:：]\s*(.*)$/i))) { r.banned = m[1]; key = 'banned'; continue; }
      if ((m = line.match(/^(?:Tương đương|Đáp án tương đương|Đáp án chấp nhận|Chấp nhận)\s*[:：]\s*(.*)$/i))) { r.alts = m[1]; key = 'alts'; continue; }
      if ((m = line.match(/^(?:Giải thích|Kiến thức)\s*[:：]\s*(.*)$/i))) { r.explanation = m[1]; key = 'explanation'; continue; }
      if ((m = line.match(/^(?:Chế độ|Che do)\s*[:：]\s*(.*)$/i))) { r.mode = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Hình ảnh|Ảnh|Media)\s*[:：]\s*(.*)$/i))) { r.media = m[1]; key = null; continue; }
      if ((m = line.match(/^(?:Gợi ý mẫu|Ví dụ thực tế|Gợi ý)\s*[:：]\s*(.*)$/i))) { r.hint = m[1]; key = 'hint'; continue; }
      if ((m = line.match(/^(?:Đoạn mã|Mã|Code)\s*[:：]\s*(.*)$/i))) { if (m[1] && !/^```/.test(m[1])) code.push(m[1]); key = 'code'; continue; }
      if ((m = line.match(/^(?:Mức độ|Muc do)\s*[:：]\s*(.*)$/i))) { r.level = m[1]; continue; }
      if (key && key !== 'code') r[key] = (r[key] ? r[key] + (key === 'banned' || key === 'alts' ? '; ' : '\n') : '') + line;
    }
    r.code = code.join('\n');
    try { questions.push(rowToCard(r)); } catch (e) { errors.push(`Thẻ ${bi + 1}: ${e.message}`); }
  });
  return { questions, errors, found: blocks.length };
}
// Văn bản dán từ Word: chứa thẻ từ khóa ("Thẻ 1:") và/hoặc câu hỏi ("Câu 1:") để chuyển thành thẻ nháp
function parseWordText(text) {
  const c = parseCardText(text); const q = parseQuestionText(text);
  const errors = [...c.errors]; const drafts = [];
  q.questions.forEach((x, i) => { const d = toDraft(x, `Câu ${i + 1}`, errors); if (d) drafts.push(d); });
  errors.push(...q.errors);
  if (!c.found && !q.questions.length && !q.errors.length) errors.push('Không tìm thấy thẻ nào. Mỗi thẻ bắt đầu bằng "Thẻ 1: <từ khóa>"; câu hỏi cần chuyển thành thẻ bắt đầu bằng "Câu 1:".');
  return { questions: c.questions, drafts, errors };
}

const HEADERS = ['STT', 'Từ khóa', 'Từ cấm', 'Đáp án tương đương', 'Giải thích', 'Chế độ', 'Hình ảnh (URL)', 'Đoạn mã', 'Gợi ý mẫu', 'Mức độ', 'Điểm'];
const Q_HEADERS = ['STT', 'Dạng câu hỏi', 'Mức độ', 'Nội dung câu hỏi', 'Phương án A', 'Phương án B', 'Phương án C', 'Phương án D', 'Đáp án đúng', 'Giải thích'];

function templateWorkbook() {
  const rows = [
    [1, 'Thuật toán', 'Bước; Giải quyết; Bài toán; Trình tự', 'Giải thuật', 'Thuật toán là dãy hữu hạn các thao tác được sắp xếp theo một trình tự xác định để giải quyết một bài toán.', 'Cấm từ', '', '', 'Giống như một công thức hướng dẫn máy tính làm việc từ đầu đến cuối.', 'Nhận biết', 100],
    [2, 'Vòng lặp', 'Lặp; Lặp lại; Nhiều lần; for; while', 'Lặp | Cấu trúc lặp', 'Vòng lặp cho phép thực hiện một khối lệnh nhiều lần.', 'Bí mật lập trình', '', 'for i in range(3):\n    print("Xin chào")', 'In một câu chào ba lần mà chỉ viết lệnh in một lần.', 'Thông hiểu', 100],
    [3, 'Quang hợp', 'Ánh sáng; Diệp lục; Lá; Khí CO2', '', 'Quang hợp: cây xanh dùng năng lượng ánh sáng biến CO2 và nước thành chất hữu cơ, thải ra oxy.', 'Ví dụ thực tế', '', '', 'Cây cảnh để trong phòng tối lâu ngày sẽ vàng úa.', 'Nhận biết', 100],
    [4, 'Bàn phím', 'Gõ; Phím; Chữ; Nhập', 'Keyboard', 'Bàn phím là thiết bị vào dùng để nhập chữ, số và lệnh vào máy tính.', 'Ba từ duy nhất', '', '', '', 'Nhận biết', 100],
    [5, 'Số nguyên tố', 'Chia hết; Ước; Hai ước', 'Nguyên tố', 'Số nguyên tố là số tự nhiên lớn hơn 1, chỉ có hai ước là 1 và chính nó.', 'Siêu tốc', '', '', '', 'Thông hiểu', 100],
  ];
  const ws = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
  ws['!cols'] = [6, 18, 34, 22, 50, 16, 24, 30, 40, 12, 8].map(w => ({ wch: w }));
  const qrows = [
    [1, 'Một đáp án', 'Nhận biết', 'Thiết bị nào dùng để đưa hình ảnh ra ngoài cho người dùng xem?', 'Màn hình', 'Bàn phím', 'Chuột', 'Micro', 'A', 'Màn hình là thiết bị ra.'],
    [2, 'Trả lời ngắn', 'Nhận biết', 'Đơn vị nhỏ nhất dùng để biểu diễn thông tin trong máy tính là gì?', '', '', '', '', 'bit | binary digit', 'Bit chỉ nhận một trong hai giá trị 0 hoặc 1.'],
    [3, 'Đúng/Sai', 'Nhận biết', 'Biến dùng để lưu trữ dữ liệu trong chương trình.', '', '', '', '', 'Đúng', 'Từ khóa gợi ý: Biến (giáo viên cần nhập từ khóa khi duyệt thẻ).'],
  ];
  const wsq = XLSX.utils.aoa_to_sheet([Q_HEADERS, ...qrows]);
  wsq['!cols'] = [6, 14, 12, 56, 18, 18, 18, 18, 16, 40].map(w => ({ wch: w }));
  const guide = [
    ['HƯỚNG DẪN NHẬP THẺ TỪ KHÓA – MẬT NGỮ CẤM'],
    [''],
    ['Cột', 'Cách điền'],
    ['Từ khóa', 'Từ khóa bí mật mà đồng đội phải đoán (bắt buộc). Chỉ người gợi ý mới nhìn thấy.'],
    ['Từ cấm', 'Các từ người gợi ý KHÔNG được dùng, cách nhau dấu ; (hệ thống tự cấm thêm chính từ khóa). Kiểm tra không phân biệt hoa thường, có dấu hay không dấu.'],
    ['Đáp án tương đương', 'Các cách gọi khác được chấp nhận khi đoán, cách nhau dấu | hoặc ;'],
    ['Giải thích', 'Kiến thức hiện ra khi công bố từ khóa ở cuối mỗi lượt.'],
    ['Chế độ', 'Để trống = dùng được cho mọi chế độ phù hợp. Hoặc ghi: Cấm từ, Hình ảnh bí mật, Ba từ duy nhất, Bí mật lập trình, Ví dụ thực tế, Siêu tốc.'],
    ['Hình ảnh (URL)', 'Ảnh bí mật cho chế độ Hình ảnh bí mật (có thể tải ảnh lên trong trang soạn thẻ).'],
    ['Đoạn mã', 'Đoạn mã cho chế độ Bí mật lập trình: người gợi ý mô tả chức năng của đoạn mã.'],
    ['Gợi ý mẫu', 'Không bắt buộc: lời gợi ý mẫu dùng khi học sinh tự học một mình.'],
    [''],
    ['Trang "Câu hỏi cần chuyển": điền câu Một đáp án / Nhiều đáp án / Đúng/Sai / Trả lời ngắn. Hệ thống tạo THẺ NHÁP (từ khóa = đáp án đúng, từ cấm gợi ý từ nội dung câu hỏi); giáo viên xem, sửa và duyệt trước khi lưu.'],
    ['Công thức toán đặt trong $...$ (LaTeX). Đoạn mã đặt giữa ``` và ```.'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(guide);
  ws2['!cols'] = [{ wch: 24 }, { wch: 110 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Thẻ từ khóa');
  XLSX.utils.book_append_sheet(wb, wsq, 'Câu hỏi cần chuyển');
  XLSX.utils.book_append_sheet(wb, ws2, 'Hướng dẫn');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = { docxToText, parseWorkbook, parseWordText, parseCardText, templateWorkbook, HEADERS };

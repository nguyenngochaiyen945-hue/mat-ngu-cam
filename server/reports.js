// Báo cáo kết quả Mật Ngữ Cấm: kết quả từng học sinh (điểm kiến thức khi đoán, điểm diễn đạt khi gợi ý), từng đội,
// từng thẻ từ khóa (tỉ lệ đoán đúng, từ khóa lớp chưa đoán được), lời gợi ý và đáp án; xuất Excel / CSV / PDF
'use strict';
const path = require('path');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');
const { db } = require('./db');
const T = require('../public/js/shared/taboo.mjs');

const plain = (s) => T.speakable(s).replace(/\n+/g, ' ').trim();
const js = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

function buildReport(sessionId, teacherId) {
  const s = db.prepare('SELECT * FROM game_sessions WHERE id=? AND teacher_id=?').get(sessionId, teacherId);
  if (!s) return null;
  const settings = js(s.settings, {});
  const questions = js(s.questions_snapshot, []);
  const players = db.prepare('SELECT * FROM session_players WHERE session_id=? ORDER BY knowledge DESC, correct DESC, name').all(sessionId);
  const answers = db.prepare('SELECT * FROM answers WHERE session_id=? ORDER BY created_at').all(sessionId);
  const info = js(s.case_info || '{}', {}) || {};
  const titlesOf = new Map(); (info.titles || []).forEach(t => { if (!t.player) return; const a = titlesOf.get(t.player) || []; a.push(t.name); titlesOf.set(t.player, a); });
  const teamTitle = (info.titles || []).find(t => t.key === 'team');

  const students = players.map(p => {
    const d = js(p.race_detail || '{}', {}) || {};
    const look = js(p.hero || '{}', {}) || {};
    const guessTurns = p.answered || 0; const correct = p.correct || 0;
    const knowledge = Math.round((p.knowledge || 0) * 10) / 10; const express = Math.round((p.coins || 0) * 10) / 10;
    const titles = (titlesOf.get(p.name) || []).slice(); if (teamTitle && d.team && teamTitle.team === d.team) titles.push(teamTitle.name);
    return {
      id: p.id, name: p.name, studentCode: p.student_code, avatar: look.avatar || '', avatarName: T.AVATARS[look.avatar]?.name || '', team: d.team || '',
      knowledge, express, total: Math.round((knowledge + express) * 10) / 10,
      guessTurns, correct, wrongTries: p.wrong || 0, guessRate: guessTurns ? Math.round(correct / guessTurns * 100) : 0,
      giverTurns: p.popped || 0, helped: d.helped || 0, helpedOf: d.helpedOf || 0, helpRate: d.helpedOf ? Math.round(d.helped / d.helpedOf * 100) : 0,
      clues: p.energy || 0, fouls: p.gold || 0, clean: d.clean || 0, bestStreak: p.best_streak || 0,
      items: (d.items || []).map(k => T.ITEMS[k]?.name || k), titles,
    };
  }).sort((a, b) => b.total - a.total || b.correct - a.correct).map((r, i) => ({ ...r, rank: i + 1 }));

  const history = info.history || [];
  // thống kê từng thẻ từ khóa đã dùng
  const cardMap = new Map();
  for (const h of history) for (const r of h.rows) {
    const c = cardMap.get(r.qi) || { qi: r.qi, number: r.qi + 1, word: r.word, modes: new Set(), teams: [], correct: 0, total: 0, fouls: 0 };
    c.modes.add(T.MODES[r.mode]?.name || r.mode); c.teams.push(r.team); c.correct += r.correct; c.total += r.total; c.fouls += r.fouls; cardMap.set(r.qi, c);
  }
  const cards = [...cardMap.values()].map(c => { const q = questions[c.qi] || { data: {} };
    return { number: c.number, word: c.word, alts: (q.data.alts || []).join(', '), banned: (q.data.banned || []).join(', '), explanation: plain(q.data.explanation || ''), modes: [...c.modes].join(', '),
      teams: c.teams.join(', '), correct: c.correct, total: c.total, rate: c.total ? Math.round(c.correct / c.total * 100) : 0, fouls: c.fouls }; }).sort((a, b) => a.rate - b.rate);
  const missed = cards.filter(c => c.total && c.rate < 50);
  const teams = (info.teams || []).map(t => ({ ...t, rate: t.chances ? Math.round(t.correct / t.chances * 100) : 0 })).sort((a, b) => b.score - a.score);
  const turns = history.flatMap(h => h.rows.map(r => ({ round: h.round, mode: T.MODES[r.mode]?.name || r.mode, event: h.event ? h.event.split('+').map(e => T.EVENTS[e]?.name || e).join(', ') : '', team: r.team, word: r.word, giver: r.giver, clues: (r.clues || []).join(' / '), fouls: r.fouls, correct: r.correct, total: r.total })));
  const pname = new Map(players.map(p => [p.id, p.name]));
  const guesses = answers.filter(a => /^l/.test(a.round)); const gives = answers.filter(a => /^g/.test(a.round));
  const chances = teams.reduce((a, t) => a + (t.chances || 0), 0); const okAll = teams.reduce((a, t) => a + (t.correct || 0), 0);
  return {
    session: { id: s.id, code: s.code, title: s.set_title, created_at: s.created_at, started_at: s.started_at, ended_at: s.ended_at, status: s.status, minutes: settings.minutes },
    summary: { players: players.length, teams: teams.length, rounds: history.length, cards: cards.length, rate: chances ? Math.round(okAll / chances * 100) : 0, correct: okAll, chances,
      avgKnowledge: students.length ? Math.round(students.reduce((a, b) => a + b.knowledge, 0) / students.length) : 0,
      avgExpress: students.length ? Math.round(students.reduce((a, b) => a + b.express, 0) / students.length) : 0,
      fouls: students.reduce((a, b) => a + b.fouls, 0), guesses: guesses.length },
    students, cards, missed, teams, turns,
    game: { finished: s.status === 'ended' || !!info.summary, classTitle: info.summary ? info.summary.classTitle : '', titles: info.titles || [],
      settings: { minutes: settings.minutes, rounds: settings.rounds, teamSize: settings.teamSize, teamCount: settings.teamCount, clueSec: settings.clueSec, guessSec: settings.guessSec, modes: (settings.modes || []).map(m => T.MODES[m]?.name || m), className: settings.className || '' } },
    detail: [
      ...gives.map(a => ({ player: pname.get(a.player_id) || '', round: +String(a.round).replace(/\D/g, '') || 0, role: 'Gợi ý', card: a.q_index + 1, word: questions[a.q_index]?.data?.word || '', text: (js(a.answer, []) || []).join(' / ').slice(0, 400), result: `${Math.round(a.ratio * 100)}% đồng đội đoán đúng`, points: Math.round(a.points), sec: Math.round(a.time_ms / 100) / 10, at: a.created_at })),
      ...guesses.map(a => ({ player: pname.get(a.player_id) || '', round: +String(a.round).replace(/\D/g, '') || 0, role: 'Đoán', card: a.q_index + 1, word: questions[a.q_index]?.data?.word || '', text: String(a.answer || '').slice(0, 100), result: a.is_correct ? 'Đúng' : 'Chưa đúng', points: Math.round(a.points), sec: Math.round(a.time_ms / 100) / 10, at: a.created_at })),
    ].sort((a, b) => a.round - b.round || a.at - b.at).map(({ at, ...x }) => x),
  };
}

const fmtDate = (t) => t ? new Date(t).toLocaleString('vi-VN', { timeZone: process.env.TZ_DISPLAY || 'Asia/Ho_Chi_Minh' }) : '';

function studentsTable(r) {
  return [['Hạng', 'Họ tên', 'Mã HS', 'Đội', 'Nhân vật', 'Tổng điểm', 'Điểm kiến thức (đoán)', 'Điểm diễn đạt (gợi ý)', 'Lượt đoán', 'Đoán đúng', 'Tỉ lệ đoán đúng (%)', 'Lần đoán chưa đúng',
    'Lượt gợi ý', 'Đồng đội đoán đúng nhờ gợi ý', 'Tỉ lệ hiểu ý (%)', 'Lời gợi ý hợp lệ', 'Lần chạm từ cấm', 'Chuỗi đoán đúng dài nhất', 'Danh hiệu', 'Huy hiệu'],
    ...r.students.map(p => [p.rank, p.name, p.studentCode, p.team, p.avatarName, p.total, p.knowledge, p.express, p.guessTurns, p.correct, p.guessRate, p.wrongTries,
      p.giverTurns, `${p.helped}/${p.helpedOf}`, p.helpRate, p.clues, p.fouls, p.bestStreak, p.titles.join(', '), p.items.join(', ')])];
}

function toXlsx(r) {
  const wb = XLSX.utils.book_new(); const g = r.game;
  const info = [['BÁO CÁO KẾT QUẢ – MẬT NGỮ CẤM – HIỂU Ý ĐỒNG ĐỘI'], [], ['Bộ thẻ', r.session.title], ['Mã phòng', r.session.code], ['Lớp', g.settings.className], ['Thời gian', fmtDate(r.session.started_at || r.session.created_at)],
    ['Số học sinh', r.summary.players], ['Số đội', r.summary.teams], ['Số lượt', r.summary.rounds], ['Chế độ đã chọn', g.settings.modes.join(', ')], ['Số thẻ đã dùng', r.summary.cards],
    ['Tỉ lệ đoán đúng của lớp (%)', r.summary.rate], ['Lượt đoán đúng', `${r.summary.correct}/${r.summary.chances}`], ['Điểm kiến thức TB', r.summary.avgKnowledge], ['Điểm diễn đạt TB', r.summary.avgExpress],
    ['Số lần chạm từ cấm (không trừ điểm)', r.summary.fouls], ['Danh hiệu tập thể', g.classTitle],
    [], ['Danh hiệu', 'Học sinh / Đội'], ...g.titles.map(t => [t.name, t.player || ('Đội ' + t.team)]),
    [], ['Từ khóa lớp chưa đoán được – cần củng cố', 'Tỉ lệ đoán đúng (%)', 'Giải thích'], ...r.missed.map(c => [c.word, c.rate, c.explanation])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(info), 'Tổng quan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(studentsTable(r)), 'Học sinh');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Hạng', 'Đội', 'Điểm đội', 'Lượt đoán đúng', 'Cơ hội đoán', 'Tỉ lệ hiểu ý (%)', 'Thành viên'],
    ...r.teams.map((t, i) => [i + 1, t.name, t.score, t.correct, t.chances, t.rate, (t.members || []).join(', ')])]), 'Đội');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Thẻ', 'Từ khóa', 'Đáp án tương đương', 'Từ cấm', 'Chế độ', 'Đội dùng', 'Đoán đúng', 'Cơ hội', 'Tỉ lệ (%)', 'Chạm từ cấm', 'Giải thích'],
    ...r.cards.map(c => [c.number, c.word, c.alts, c.banned, c.modes, c.teams, c.correct, c.total, c.rate, c.fouls, c.explanation])]), 'Thẻ từ khóa');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Lượt', 'Chế độ', 'Tình huống', 'Đội', 'Từ khóa', 'Người gợi ý', 'Lời gợi ý', 'Chạm từ cấm', 'Đoán đúng', 'Số bạn đoán'],
    ...r.turns.map(t => [t.round, t.mode, t.event, t.team, t.word, t.giver, t.clues, t.fouls, t.correct, t.total])]), 'Các lượt');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Học sinh', 'Lượt', 'Vai', 'Thẻ', 'Từ khóa', 'Lời gợi ý / Đáp án', 'Kết quả', 'Điểm', 'Giây'],
    ...r.detail.map(d => [d.player, d.round, d.role, d.card, d.word, d.text, d.result, d.points, d.sec])]), 'Chi tiết');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

function toCsv(r) {
  const rows = studentsTable(r);
  const esc = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(row => row.map(esc).join(',')).join('\r\n');
}

function toPdf(r, res) {
  const fonts = path.join(__dirname, '..', 'fonts');
  const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Báo cáo Mật Ngữ Cấm' } });
  doc.registerFont('R', path.join(fonts, 'DejaVuSans.ttf'));
  doc.registerFont('B', path.join(fonts, 'DejaVuSans-Bold.ttf'));
  doc.pipe(res);
  const W = doc.page.width - 80; const g = r.game;
  doc.font('B').fontSize(17).fillColor('#9d174d').text('BÁO CÁO KẾT QUẢ – MẬT NGỮ CẤM', { align: 'center' });
  doc.moveDown(0.3).font('R').fontSize(10).fillColor('#333')
    .text(`Bộ thẻ: ${r.session.title}   •   Mã phòng: ${r.session.code}${g.settings.className ? '   •   Lớp: ' + g.settings.className : ''}`, { align: 'center' })
    .text(`Thời gian: ${fmtDate(r.session.started_at || r.session.created_at)}`, { align: 'center' });
  doc.moveDown(0.8);
  const box = (label, val, x, y) => { doc.roundedRect(x, y, 120, 46, 6).fillAndStroke('#fdf2f8', '#f9a8d4'); doc.fillColor('#9d174d').font('B').fontSize(16).text(val, x, y + 6, { width: 120, align: 'center' }); doc.font('R').fontSize(8).fillColor('#555').text(label, x, y + 29, { width: 120, align: 'center' }); };
  const y0 = doc.y;
  box('Học sinh / Đội', `${r.summary.players} / ${r.summary.teams}`, 40, y0); box('Tỉ lệ đoán đúng', r.summary.rate + '%', 170, y0); box('Điểm kiến thức TB', String(r.summary.avgKnowledge), 300, y0); box('Điểm diễn đạt TB', String(r.summary.avgExpress), 430, y0);
  doc.y = y0 + 60;
  const table = (headers, widths, rows) => {
    const draw = (cells, bold, fill) => {
      const y = doc.y; const h = Math.max(16, ...cells.map((c2, i) => doc.font(bold ? 'B' : 'R').fontSize(8).heightOfString(String(c2), { width: widths[i] - 6 }) + 6));
      if (y + h > doc.page.height - 50) { doc.addPage(); return draw(cells, bold, fill); }
      if (fill) doc.rect(40, y, W, h).fill(fill);
      let x = 40; cells.forEach((c2, i) => { doc.fillColor('#222').font(bold ? 'B' : 'R').fontSize(8).text(String(c2), x + 3, y + 3, { width: widths[i] - 6 }); x += widths[i]; });
      doc.y = y + h; return null;
    };
    draw(headers, true, '#fce7f3'); rows.forEach((r2, i) => draw(r2, false, i % 2 ? '#fdf2f8' : null));
  };
  const head = (t) => { doc.font('B').fontSize(12).fillColor('#222').text(t, 40); doc.moveDown(0.3); };
  if (g.titles.length) { head('Danh hiệu'); table(['Danh hiệu', 'Học sinh / Đội'], [200, 315], g.titles.map(t => [t.name, t.player || ('Đội ' + t.team)])); doc.moveDown(0.8); }
  if (r.teams.length) { head('Kết quả các đội'); table(['#', 'Đội', 'Điểm', 'Đoán đúng', 'Hiểu ý', 'Thành viên'], [24, 80, 50, 60, 45, 256], r.teams.map((t, i) => [i + 1, t.name, t.score, `${t.correct}/${t.chances}`, t.rate + '%', (t.members || []).join(', ')])); doc.moveDown(0.8); }
  if (r.missed.length) { head('Từ khóa lớp chưa đoán được – cần củng cố'); table(['Từ khóa', 'Đúng', 'Giải thích'], [110, 45, 360], r.missed.map(c => [c.word, c.rate + '%', c.explanation.slice(0, 300)])); doc.moveDown(0.8); }
  head('Kết quả từng học sinh');
  table(['#', 'Họ tên', 'Đội', 'Tổng', 'Kiến thức', 'Diễn đạt', 'Đoán đúng', 'Hiểu ý', 'Từ cấm'], [24, 140, 70, 45, 52, 52, 52, 45, 35],
    r.students.map(p => [p.rank, p.name, p.team, p.total, p.knowledge, p.express, `${p.correct}/${p.guessTurns}`, p.helpedOf ? p.helpRate + '%' : '–', p.fouls]));
  doc.moveDown(0.8); head('Thống kê từng thẻ từ khóa');
  table(['Thẻ', 'Từ khóa', 'Chế độ', 'Đoán đúng', 'Tỉ lệ', 'Giải thích'], [28, 95, 85, 55, 40, 212], r.cards.map(c => [c.number, c.word, c.modes, `${c.correct}/${c.total}`, c.rate + '%', c.explanation.slice(0, 200)]));
  doc.end();
}

module.exports = { buildReport, toXlsx, toCsv, toPdf };

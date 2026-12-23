// Sân khấu gameshow Mật Ngữ Cấm – đồ họa hoạt hình 2.5D vẽ hoàn toàn bằng Canvas (nguyên bản, không dùng ảnh hay emoji):
// màn hình LED lớn, sàn sân khấu tròn viền đèn LED chạy, giàn đèn quét theo diễn biến, MC robot "Chíp" có nhiều biểu cảm
// (vui, ngạc nhiên, cười, giơ biển cảnh báo từ cấm, suy nghĩ), hộp từ khóa bí mật rung – mở khóa – lật thẻ phát sáng,
// khu vực riêng của từng đội (bục màu, biểu tượng, linh vật, thanh tiến độ) và máy quay chuyển cảnh theo trò chơi.
import { audioSettings, cue } from './audio.js';

export const W = 1600, H = 900;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const hr = (i, k = 0) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
export const shade = (hex, f) => {
  const n = parseInt(String(hex).slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const lin = (c, x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };
const rad = (c, x, y, r, stops) => { const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); stops.forEach(([o, col]) => g.addColorStop(o, col)); return g; };
function ball(c, x, y, r, col) { c.fillStyle = rad(c, x, y, r, [[0, shade(col, 0.45)], [0.6, col], [1, shade(col, -0.35)]]); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function fitText(c, text, max, size, weight = 900) { let s = size; c.font = `${weight} ${s}px system-ui, sans-serif`; while (s > 10 && c.measureText(text).width > max) { s -= 2; c.font = `${weight} ${s}px system-ui, sans-serif`; } return s; }

// ---------------- Biểu tượng đội (vẽ vector) ----------------
export function drawIcon(c, key, x, y, r, col = '#fff') {
  c.save(); c.translate(x, y); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.18; c.lineJoin = 'round'; c.lineCap = 'round';
  const star = (n, ro, ri, rot = -Math.PI / 2) => { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n; const rr2 = i % 2 ? ri : ro; c.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); } c.closePath(); c.fill(); };
  switch (key) {
    case 'star': star(5, r, r * 0.45); break;
    case 'bolt': c.beginPath(); c.moveTo(r * 0.2, -r); c.lineTo(-r * 0.55, r * 0.12); c.lineTo(-r * 0.02, r * 0.12); c.lineTo(-r * 0.25, r); c.lineTo(r * 0.6, -r * 0.2); c.lineTo(r * 0.05, -r * 0.2); c.closePath(); c.fill(); break;
    case 'wave': for (let k = 0; k < 2; k++) { c.beginPath(); for (let i = 0; i <= 20; i++) { const xx = -r + i * r / 10; c.lineTo(xx, -r * 0.25 + k * r * 0.6 + Math.sin(i / 20 * TAU * 1.5) * r * 0.22); } c.stroke(); } break;
    case 'leaf': c.beginPath(); c.moveTo(-r * 0.8, r * 0.8); c.quadraticCurveTo(-r * 0.9, -r * 0.9, r * 0.85, -r * 0.85); c.quadraticCurveTo(r * 0.9, r * 0.9, -r * 0.8, r * 0.8); c.fill(); c.strokeStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.moveTo(-r * 0.6, r * 0.6); c.lineTo(r * 0.55, -r * 0.55); c.stroke(); break;
    case 'flame': c.beginPath(); c.moveTo(0, -r); c.bezierCurveTo(r * 0.9, -r * 0.2, r * 0.8, r, 0, r); c.bezierCurveTo(-r * 0.8, r, -r * 0.9, -r * 0.1, -r * 0.2, -r * 0.4); c.bezierCurveTo(-r * 0.1, -r * 0.1, r * 0.1, -r * 0.4, 0, -r); c.fill(); break;
    case 'moon': c.beginPath(); c.arc(0, 0, r, 0.6, TAU - 0.6 + TAU, false); c.arc(r * 0.45, -r * 0.1, r * 0.75, TAU - 0.9, 0.9, true); c.fill(); break;
    case 'gem': c.beginPath(); c.moveTo(-r * 0.9, -r * 0.3); c.lineTo(-r * 0.45, -r * 0.85); c.lineTo(r * 0.45, -r * 0.85); c.lineTo(r * 0.9, -r * 0.3); c.lineTo(0, r); c.closePath(); c.fill(); break;
    case 'arc': c.lineWidth = r * 0.26; [0.95, 0.65].forEach(k => { c.beginPath(); c.arc(0, r * 0.4, r * k, Math.PI, TAU); c.stroke(); }); break;
    case 'peak': c.beginPath(); c.moveTo(-r, r * 0.7); c.lineTo(-r * 0.2, -r * 0.8); c.lineTo(r * 0.25, 0); c.lineTo(r * 0.5, -r * 0.4); c.lineTo(r, r * 0.7); c.closePath(); c.fill(); break;
    case 'sun': c.beginPath(); c.arc(0, 0, r * 0.5, 0, TAU); c.fill(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); c.stroke(); } break;
    case 'ring': c.beginPath(); c.arc(0, 0, r * 0.5, 0, TAU); c.fill(); c.save(); c.scale(1, 0.35); c.lineWidth = r * 0.16; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.restore(); break;
    case 'snow': for (let i = 0; i < 3; i++) { c.save(); c.rotate(i * Math.PI / 3); c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r); c.moveTo(-r * 0.3, -r * 0.7); c.lineTo(0, -r * 0.45); c.lineTo(r * 0.3, -r * 0.7); c.moveTo(-r * 0.3, r * 0.7); c.lineTo(0, r * 0.45); c.lineTo(r * 0.3, r * 0.7); c.stroke(); c.restore(); } break;
    case 'rocket': c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 0.55, -r * 0.3, r * 0.35, r * 0.5); c.lineTo(-r * 0.35, r * 0.5); c.quadraticCurveTo(-r * 0.55, -r * 0.3, 0, -r); c.fill(); c.beginPath(); c.moveTo(-r * 0.35, r * 0.2); c.lineTo(-r * 0.7, r * 0.75); c.lineTo(-r * 0.3, r * 0.6); c.moveTo(r * 0.35, r * 0.2); c.lineTo(r * 0.7, r * 0.75); c.lineTo(r * 0.3, r * 0.6); c.fill(); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.arc(0, -r * 0.25, r * 0.18, 0, TAU); c.fill(); break;
    case 'clover': for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + Math.PI / 4; c.beginPath(); c.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.42, 0, TAU); c.fill(); } break;
    case 'sea': star(5, r, r * 0.55, -Math.PI / 2 + 0.2); break;
    default: c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); c.fill();
  }
  c.restore();
}

// ---------------- MC robot "Chíp" ----------------
// st: { face: 'happy'|'wow'|'laugh'|'warn'|'think'|'talk', talk: 0..1, wave: 0..1, sign: 0..1, jump: 0..1, lean: -1..1 }
export function drawMC(c, x, y, s, t, st = {}) {
  const face = st.face || 'happy';
  const bob = Math.sin(t * 2.2) * 4 * s - (st.jump || 0) * 40 * s;
  const lean = (st.lean || 0) * 0.12 + Math.sin(t * 1.3) * 0.03;
  c.save(); c.translate(x, y);
  // bóng đổ
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0, 6 * s, 70 * s * (1 - (st.jump || 0) * 0.3), 14 * s, 0, 0, TAU); c.fill();
  c.translate(0, bob); c.rotate(lean);
  // bánh xe / đế
  c.fillStyle = lin(c, 0, -30 * s, 0, 0, [[0, '#5b6787'], [1, '#2a3150']]); rr(c, -42 * s, -34 * s, 84 * s, 34 * s, 16 * s); c.fill();
  c.fillStyle = '#ffd23f'; for (let i = 0; i < 5; i++) { c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6 + i); c.beginPath(); c.arc((-28 + i * 14) * s, -17 * s, 3.5 * s, 0, TAU); c.fill(); } c.globalAlpha = 1;
  // thân
  c.fillStyle = lin(c, -60 * s, -150 * s, 60 * s, -40 * s, [[0, '#f5f7ff'], [0.55, '#cdd6f2'], [1, '#8f9cc8']]);
  c.beginPath(); c.moveTo(-50 * s, -40 * s); c.quadraticCurveTo(-62 * s, -150 * s, 0, -152 * s); c.quadraticCurveTo(62 * s, -150 * s, 50 * s, -40 * s); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(40,50,90,.35)'; c.lineWidth = 2 * s; c.stroke();
  // nơ bướm + bảng ngực
  c.fillStyle = '#ff3d7f'; c.beginPath(); c.moveTo(0, -132 * s); c.lineTo(-22 * s, -144 * s); c.lineTo(-22 * s, -120 * s); c.closePath(); c.fill(); c.beginPath(); c.moveTo(0, -132 * s); c.lineTo(22 * s, -144 * s); c.lineTo(22 * s, -120 * s); c.closePath(); c.fill();
  ball(c, 0, -132 * s, 6 * s, '#ff3d7f');
  c.fillStyle = '#1c2246'; rr(c, -26 * s, -108 * s, 52 * s, 36 * s, 8 * s); c.fill();
  for (let i = 0; i < 6; i++) { c.fillStyle = ['#ff4d8d', '#ffc928', '#38bdf8', '#4ade80', '#a78bfa', '#ff7a3d'][i]; c.globalAlpha = 0.45 + 0.55 * (Math.sin(t * 5 + i * 1.1) > 0 ? 1 : 0.3); c.fillRect((-20 + (i % 3) * 14) * s, (-102 + Math.floor(i / 3) * 14) * s, 10 * s, 9 * s); } c.globalAlpha = 1;
  // tay
  const arm = (side, ang, len, holdMic) => {
    c.save(); c.translate(side * 50 * s, -118 * s); c.rotate(ang);
    c.strokeStyle = '#9aa6cf'; c.lineWidth = 12 * s; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, len * s); c.stroke();
    ball(c, 0, len * s, 12 * s, '#e9eefc');
    if (holdMic) { c.fillStyle = '#2b2f42'; rr(c, -4 * s, (len - 30) * s, 8 * s, 26 * s, 3 * s); c.fill(); ball(c, 0, (len - 34) * s, 9 * s, '#c0c7da'); }
    c.restore();
  };
  const sign = st.sign || 0;
  const waveA = (st.wave || 0) * (Math.sin(t * 10) * 0.4 + 1.9);
  arm(-1, 0.35 + waveA - sign * 2.6, 58, false);
  arm(1, -0.4 - (st.talk || 0) * 0.5 + Math.sin(t * 3) * 0.05, 52, true);
  // biển cảnh báo từ cấm
  if (sign > 0.02) {
    c.save(); c.translate(-70 * s, -230 * s - (1 - sign) * 40 * s); c.rotate(Math.sin(t * 9) * 0.08 * sign);
    c.strokeStyle = '#6b4a2b'; c.lineWidth = 8 * s; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 110 * s); c.stroke();
    c.fillStyle = '#ff2d55'; c.strokeStyle = '#fff'; c.lineWidth = 5 * s; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * TAU / 8; c.lineTo(Math.cos(a) * 58 * s, -20 * s + Math.sin(a) * 58 * s); } c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${21 * s}px system-ui, sans-serif`; c.fillText('TỪ', 0, -34 * s); c.fillText('CẤM!', 0, -8 * s);
    c.restore();
  }
  // đầu
  c.save(); c.translate(0, -186 * s); c.rotate(Math.sin(t * 1.7) * 0.05 + (face === 'think' ? -0.12 : 0) + (face === 'laugh' ? Math.sin(t * 16) * 0.05 : 0));
  c.strokeStyle = '#9aa6cf'; c.lineWidth = 5 * s; c.beginPath(); c.moveTo(0, -46 * s); c.quadraticCurveTo(8 * s, -66 * s, 0, -76 * s); c.stroke();
  ball(c, 0, -80 * s, 9 * s, face === 'warn' ? (Math.sin(t * 14) > 0 ? '#ff2d55' : '#ff9db1') : '#ffd23f');
  c.fillStyle = lin(c, -60 * s, -50 * s, 60 * s, 50 * s, [[0, '#ffffff'], [0.6, '#d6def6'], [1, '#97a3cd']]); rr(c, -62 * s, -48 * s, 124 * s, 96 * s, 34 * s); c.fill();
  ball(c, -64 * s, 0, 13 * s, '#ff4d8d'); ball(c, 64 * s, 0, 13 * s, '#ff4d8d');
  // màn hình mặt
  c.fillStyle = '#0d1233'; rr(c, -48 * s, -34 * s, 96 * s, 68 * s, 22 * s); c.fill();
  c.fillStyle = 'rgba(120,200,255,.08)'; rr(c, -44 * s, -30 * s, 50 * s, 18 * s, 9 * s); c.fill();
  const eyeC = face === 'warn' ? '#ff5577' : '#6ef3ff';
  c.strokeStyle = eyeC; c.fillStyle = eyeC; c.lineWidth = 5 * s; c.lineCap = 'round'; c.shadowColor = eyeC; c.shadowBlur = 10 * s;
  const blink = (Math.sin(t * 0.9) > 0.985) ? 0.15 : 1;
  const eye = (ex) => {
    if (face === 'happy' || face === 'talk') { c.beginPath(); c.ellipse(ex, -6 * s, 8 * s, 10 * s * blink, 0, 0, TAU); c.fill(); }
    else if (face === 'wow') { c.beginPath(); c.arc(ex, -6 * s, 11 * s, 0, TAU); c.stroke(); c.beginPath(); c.arc(ex, -6 * s, 4 * s, 0, TAU); c.fill(); }
    else if (face === 'laugh') { c.beginPath(); c.moveTo(ex - 10 * s, -2 * s); c.lineTo(ex, -12 * s); c.lineTo(ex + 10 * s, -2 * s); c.stroke(); }
    else if (face === 'warn') { c.beginPath(); c.moveTo(ex - 10 * s, -14 * s); c.lineTo(ex + 10 * s, 0); c.moveTo(ex + 10 * s, -14 * s); c.lineTo(ex - 10 * s, 0); c.stroke(); }
    else if (face === 'think') { c.beginPath(); c.moveTo(ex - 9 * s, -6 * s); c.lineTo(ex + 9 * s, -6 * s); c.stroke(); }
  };
  eye(-20 * s); eye(20 * s);
  // miệng
  const talk = st.talk || 0; const open = talk * (0.5 + 0.5 * Math.abs(Math.sin(t * 13)));
  c.beginPath();
  if (face === 'laugh') { c.arc(0, 12 * s, 14 * s, 0, Math.PI); c.closePath(); c.fill(); }
  else if (face === 'wow') { c.ellipse(0, 18 * s, 7 * s, 9 * s, 0, 0, TAU); c.stroke(); }
  else if (face === 'warn') { c.moveTo(-14 * s, 20 * s); for (let i = 0; i <= 6; i++) c.lineTo((-14 + i * 28 / 6) * s, (20 + (i % 2 ? -5 : 2)) * s); c.stroke(); }
  else if (face === 'think') { c.moveTo(-10 * s, 18 * s); c.quadraticCurveTo(4 * s, 14 * s, 14 * s, 20 * s); c.stroke(); }
  else { c.ellipse(0, 15 * s, 14 * s, 3 * s + open * 9 * s, 0, 0, Math.PI); c.stroke(); }
  c.shadowBlur = 0;
  if (face === 'think') { c.fillStyle = '#ffd23f'; c.font = `900 ${26 * s}px system-ui`; c.textAlign = 'center'; c.fillText('?', 60 * s, -50 * s + Math.sin(t * 4) * 4 * s); }
  if (face === 'laugh') { c.fillStyle = 'rgba(110,243,255,.8)'; [-1, 1].forEach(d => { c.beginPath(); c.arc(d * 36 * s, 2 * s + (t * 30 % 18) * s, 3 * s, 0, TAU); c.fill(); }); }
  c.restore();
  c.restore();
}

// ---------------- Linh vật của đội ----------------
export function drawMascot(c, x, y, s, t, col, iconKey, idx = 0, mood = 0) {
  const hop = mood > 0 ? Math.abs(Math.sin(t * 9)) * 16 * s * mood : Math.sin(t * 2 + idx) * 2 * s;
  c.save(); c.translate(x, y - hop);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, hop + 2, 26 * s, 6 * s, 0, 0, TAU); c.fill();
  const v = idx % 4; const dark = shade(col, -0.35);
  // tai / sừng / mầm lá theo kiểu linh vật
  c.fillStyle = col;
  if (v === 0) { ball(c, -18 * s, -52 * s, 10 * s, col); ball(c, 18 * s, -52 * s, 10 * s, col); }
  else if (v === 1) { c.beginPath(); c.moveTo(-24 * s, -38 * s); c.lineTo(-16 * s, -68 * s); c.lineTo(-4 * s, -46 * s); c.closePath(); c.fill(); c.beginPath(); c.moveTo(24 * s, -38 * s); c.lineTo(16 * s, -68 * s); c.lineTo(4 * s, -46 * s); c.closePath(); c.fill(); }
  else if (v === 2) { c.strokeStyle = dark; c.lineWidth = 3 * s; c.beginPath(); c.moveTo(0, -48 * s); c.lineTo(0, -66 * s); c.stroke(); ball(c, 0, -70 * s, 7 * s, '#ffe14d'); }
  else { c.fillStyle = '#7ee06a'; c.beginPath(); c.ellipse(-8 * s, -62 * s, 6 * s, 14 * s, -0.6, 0, TAU); c.fill(); c.beginPath(); c.ellipse(8 * s, -62 * s, 6 * s, 14 * s, 0.6, 0, TAU); c.fill(); }
  // thân hạt đậu
  c.fillStyle = rad(c, 0, -26 * s, 34 * s, [[0, shade(col, 0.45)], [0.6, col], [1, dark]]);
  c.beginPath(); c.ellipse(0, -26 * s, 30 * s, 32 * s, 0, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.ellipse(0, -14 * s, 17 * s, 13 * s, 0, 0, TAU); c.fill();
  drawIcon(c, iconKey, 0, -14 * s, 9 * s, col);
  // mắt
  const blink = Math.sin(t * 1.1 + idx * 2) > 0.97 ? 0.2 : 1;
  [-11, 11].forEach(ex => { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(ex * s, -38 * s, 7 * s, 8 * s * blink, 0, 0, TAU); c.fill(); c.fillStyle = '#1d1630'; c.beginPath(); c.arc(ex * s + 1 * s, -37 * s, 3.8 * s * blink, 0, TAU); c.fill(); });
  c.strokeStyle = '#1d1630'; c.lineWidth = 2.4 * s; c.lineCap = 'round'; c.beginPath(); if (mood > 0) c.arc(0, -30 * s, 6 * s, 0.1, Math.PI - 0.1); else c.arc(0, -29 * s, 4 * s, 0.3, Math.PI - 0.3); c.stroke();
  // tay vẫy khi vui
  if (mood > 0) { c.strokeStyle = col; c.lineWidth = 6 * s; [-1, 1].forEach(d => { c.beginPath(); c.moveTo(d * 26 * s, -26 * s); c.lineTo(d * 40 * s, -48 * s + Math.sin(t * 14) * 5 * s); c.stroke(); }); }
  c.restore();
}

// ---------------- Sân khấu ----------------
export class StageView {
  constructor(canvas, o = {}) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.mode = o.mode || 'host';
    this.phase = 'lobby'; this.gameMode = 'taboo'; this.modeColor = '#ff4d8d';
    this.teams = []; this.tfx = new Map();   // hiệu ứng theo đội
    this.home = o.home || 'wide'; this.cam = { x: 800, y: 450, z: 1 }; this.shot = this.home; this.shotUntil = 0; this.shotTeam = -1;
    this.mc = { face: 'happy', talk: 0, wave: 0, sign: 0, jump: 0, lean: 0 }; this.mcFaceUntil = 0; this.signUntil = 0;
    this.say_ = null; this.screen = { title: 'MẬT NGỮ CẤM', sub: 'HIỂU Ý ĐỒNG ĐỘI', big: '', until: 0, color: '#ff4d8d' };
    this.box = { state: 'closed', at: 0 }; this.cards = []; this.parts = []; this.banner = null; this.panel = 0; this.panelT = 0;
    this.t0 = performance.now(); this.lastNow = 0; this.flash = 0;
    this.resize(); addEventListener('resize', () => this.resize());
    const loop = () => { this.loop(); this.raf = requestAnimationFrame(loop); }; loop();
  }
  resize() { const r = this.cv.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); this.cv.width = Math.max(1, r.width * dpr); this.cv.height = Math.max(1, r.height * dpr); }
  setPanel(f) { this.panel = clamp(f, 0, 0.5); }
  setPhase(ph, info = {}) {
    this.phase = ph;
    if (info.mode) this.setMode(info.mode);
    if (ph === 'lobby') this.setScreen('MẬT NGỮ CẤM', 'HIỂU Ý ĐỒNG ĐỘI');
    if (ph === 'intro') { this.setScreen('HIỂU Ý ĐỒNG ĐỘI', 'Gợi ý – không dùng từ cấm!'); this.wave(3); }
    if (ph === 'clue') { this.openBox(); this.setScreen(`LƯỢT ${info.round || ''}`, (info.modeName || '').toUpperCase()); }
    if (ph === 'guess') { this.setScreen('ĐANG SUY LUẬN', (info.modeName || '').toUpperCase()); this.box.state = 'open'; this.face('think', 2500); }
    if (ph === 'feedback') { this.setScreen('CÔNG BỐ TỪ KHÓA', ''); this.cards = (info.rows || []).map((r, i) => ({ ...r, at: performance.now() + 300 + i * 260 })); this.face('wow', 1600); this.setShot('screen', 4500); }
    if (ph === 'summary') { this.setScreen('TỔNG KẾT KIẾN THỨC', ''); this.cards = []; }
    if (ph === 'results' || ph === 'ended') { this.setScreen('CHÚC MỪNG!', ''); this.confetti(800, 300, 160); this.face('laugh', 4000); this.wave(4); this.setShot(this.home); }
  }
  setMode(m, color) { this.gameMode = m; if (color) this.modeColor = color; }
  setScreen(title, sub) { this.screen = { ...this.screen, title, sub, at: performance.now() }; }
  setTimer(sec) { this.screen.big = sec == null ? '' : String(sec); }
  setTeams(list) { this.teams = list || []; }
  say(text, ms = 4000) { this.say_ = { text: String(text || '').slice(0, 120), until: performance.now() + ms }; this.mc.talkUntil = performance.now() + Math.min(ms, 600 + text.length * 50); }
  face(f, ms = 1500) { this.mc.face = f; this.mcFaceUntil = performance.now() + ms; }
  wave(sec = 1.5) { this.mc.waveUntil = performance.now() + sec * 1000; }
  setShot(s, ms = 0, team = -1) { this.shot = s; this.shotUntil = ms ? performance.now() + ms : 0; this.shotTeam = team; }
  openBox() { this.box = { state: 'shake', at: performance.now() }; if (!audioSettings.calm) this.setShot('box', 2600); cue('shake'); setTimeout(() => { if (this.box.state === 'shake') { this.box = { state: 'open', at: performance.now() }; cue('cardOpen'); this.burst(this.boxPos().x, this.boxPos().y - 60, '#ffe14d', 26); } }, 1300); }
  banner_(text, color = '#ffc928', ms = 2600) { this.banner = { text, color, at: performance.now(), until: performance.now() + ms }; }
  // ---- hiệu ứng theo sự kiện máy chủ
  fx(e) {
    const n = performance.now();
    if (e.type === 'whistle') { this.mc.sign = 1; this.signUntil = n + 2200; this.face('warn', 2200); if (!audioSettings.calm) this.setShot('mc', 2000); this.flash = 1; cue('taboo'); const p = this.teamPos(e.team); if (p) this.tfx.set(e.team, { kind: 'foul', at: n }); }
    if (e.type === 'correct') { const p = this.teamPos(e.team); if (p) { this.burst(p.x, p.y - 80, this.teams.find(t => t.team === e.team)?.color || '#fff', 22); this.tfx.set(e.team, { kind: 'ok', at: n }); } this.mc.jump = 1; this.face('happy', 1200); cue('bingo'); }
    if (e.type === 'clue') { this.tfx.set(e.team, { kind: 'clue', at: n }); cue('clueIn'); }
    if (e.type === 'funny') { this.face('laugh', 2600); this.say(`“${e.text}”… nghe thú vị đấy!`, 2600); cue('giggle'); }
    if (e.type === 'event') { this.banner_(e.line, e.key === 'three' ? '#38bdf8' : '#ff7a3d', 3200); this.face('wow', 1800); cue(e.key === 'swap' ? 'swapRole' : 'boing'); if (e.key === 'swap' && e.team != null) this.tfx.set(e.team, { kind: 'swap', at: n }); }
    if (e.type === 'join' || e.type === 'teamJoin') { this.burst(800 + (hr(n) - 0.5) * 600, 760, '#ffe14d', 6); }
  }
  burst(x, y, col, n = 18) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU; const v = 3 + Math.random() * 7; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, life: 1, col: i % 3 ? col : '#ffffff', r: 3 + Math.random() * 4, star: i % 4 === 0 }); } }
  confetti(x, y, n = 120) { const cols = ['#ff4d8d', '#ffc928', '#38bdf8', '#4ade80', '#a78bfa', '#ff7a3d']; for (let i = 0; i < n; i++) this.parts.push({ x: x + (Math.random() - 0.5) * 1200, y: y - 400 - Math.random() * 300, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, life: 2.5, col: cols[i % 6], r: 4 + Math.random() * 5, conf: true, rot: Math.random() * TAU }); }

  // ---- bố cục
  boxPos() { return { x: 1000, y: 610 }; }
  teamPos(id) {
    const list = this.teams; const i = list.findIndex(t => t.team === id); if (i < 0) return null;
    return this.slot(i, list.length);
  }
  slot(i, n) {
    const rows = n > 8 ? 2 : 1; const per = Math.ceil(n / rows); const row = Math.floor(i / per); const k = i % per; const cnt = row === rows - 1 ? n - per * (rows - 1) : per;
    const span = Math.min(1440, cnt * 230); const x = 800 - span / 2 + (k + 0.5) * span / cnt;
    const y = rows === 1 ? 830 : (row === 0 ? 742 : 852);
    const s = rows === 1 ? clamp(1.25 - n * 0.05, 0.85, 1.1) : 0.78;
    return { x, y, s, w: Math.min(220, span / cnt - 14) };
  }
  camFor(now) {
    if (this.shotUntil && now > this.shotUntil) { this.shot = this.home; this.shotUntil = 0; }
    const p = this.panelT > 0.2;
    const shots = {
      wide: p ? { x: 760, y: 470, z: 0.95 } : { x: 800, y: 450, z: 1 },
      mc: p ? { x: 640, y: 420, z: 1.35 } : { x: 640, y: 440, z: 1.55 },
      box: p ? { x: 900, y: 500, z: 1.2 } : { x: 960, y: 520, z: 1.45 },
      screen: p ? { x: 820, y: 330, z: 1.1 } : { x: 800, y: 300, z: 1.25 },
      teams: p ? { x: 760, y: 640, z: 1.15 } : { x: 800, y: 640, z: 1.2 },
      phone: { x: 820, y: 420, z: 1.0 },
    };
    if (this.shot === 'team') { const tp = this.teamPos(this.shotTeam); if (tp) return { x: tp.x, y: tp.y - 120, z: 1.6 }; }
    return shots[this.shot] || shots.wide;
  }
  loop() {
    const now = performance.now(); const t = (now - this.t0) / 1000; const dt = Math.min(0.05, (now - (this.lastNow || now)) / 1000); this.lastNow = now;
    const target = this.camFor(now); const k = audioSettings.calm ? 1 : 1 - Math.pow(0.04, dt);
    this.cam.x = lerp(this.cam.x, target.x, k); this.cam.y = lerp(this.cam.y, target.y, k); this.cam.z = lerp(this.cam.z, target.z, k);
    this.panelT = lerp(this.panelT, this.panel, 1 - Math.pow(0.02, dt));
    const m = this.mc;
    if (now > this.mcFaceUntil) m.face = (m.talkUntil && now < m.talkUntil) ? 'talk' : 'happy';
    m.talk = lerp(m.talk, m.talkUntil && now < m.talkUntil ? 1 : 0, 0.2);
    m.wave = lerp(m.wave, m.waveUntil && now < m.waveUntil ? 1 : 0, 0.1);
    m.sign = lerp(m.sign, now < this.signUntil ? 1 : 0, 0.15);
    m.jump = Math.max(0, m.jump - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 2);
    this.draw(t, now, dt);
  }
  draw(t, now, dt) {
    const c = this.c; const cv = this.cv;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#07051a'; c.fillRect(0, 0, cv.width, cv.height);
    const base = Math.max(cv.width / W, cv.height / H) * (this.mode === 'phone' ? 1 : 1);
    const cx = cv.width * (1 - this.panelT) / 2 + (this.panelT ? cv.width * 0.0 : 0);
    const sc = base * this.cam.z * (1 - this.panelT * 0.35);
    c.setTransform(sc, 0, 0, sc, cx - this.cam.x * sc, cv.height / 2 - this.cam.y * sc);
    this.drawSet(c, t, now);
    this.drawScreen(c, t, now);
    this.drawStageFloor(c, t, now);
    this.drawBox(c, t, now);
    drawMC(c, 640, 640, 1.15, t, this.mc);
    this.drawTeams(c, t, now);
    this.drawBeams(c, t, now);
    this.drawParts(c, dt);
    this.drawBubble(c, now);
    // lớp phủ màn hình (không theo máy quay)
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) { c.fillStyle = `rgba(255,45,85,${this.flash * 0.18})`; c.fillRect(0, 0, cv.width, cv.height); }
    const vg = c.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.height * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); c.fillStyle = vg; c.fillRect(0, 0, cv.width, cv.height);
    if (this.banner && now < this.banner.until) this.drawBanner(c, now);
  }
  drawSet(c, t, now) {
    // phông nền
    c.fillStyle = lin(c, 0, -300, 0, 900, [[0, '#0b0626'], [0.6, '#1a0b3d'], [1, '#2a0f4a']]); c.fillRect(-900, -600, 3400, 2000);
    // vách LED hai bên: các cột đèn chạy theo màu chế độ
    const col = this.modeColor;
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 7; k++) {
        const x = 800 + side * (520 + k * 70); const h = 380 - k * 18;
        c.fillStyle = '#120a2c'; rr(c, x - 26, 120 + k * 10, 52, h, 10); c.fill();
        for (let j = 0; j < 9; j++) { const on = (Math.sin(t * 3 - k * 0.6 - j * 0.5 + (side > 0 ? 1 : 0)) + 1) / 2; c.fillStyle = rgba(j % 3 === 0 ? '#ffc928' : col, 0.12 + on * 0.6); rr(c, x - 18, 134 + k * 10 + j * (h - 30) / 9, 36, (h - 50) / 9, 4); c.fill(); }
      }
    }
    // giàn đèn
    c.fillStyle = '#1b1438'; c.fillRect(-200, -40, 2000, 34);
    for (let i = 0; i < 26; i++) { c.strokeStyle = '#2c2457'; c.lineWidth = 3; c.beginPath(); c.moveTo(-200 + i * 80, -40); c.lineTo(-160 + i * 80, -6); c.stroke(); }
    for (let i = 0; i < 9; i++) { const x = 160 + i * 160; c.fillStyle = '#2a2350'; rr(c, x - 16, -8, 32, 26, 6); c.fill(); c.fillStyle = (i + Math.floor(t * 2)) % 3 === 0 ? '#ffe9a8' : '#fff'; c.beginPath(); c.arc(x, 18, 9, 0, TAU); c.fill(); }
  }
  drawScreen(c, t, now) {
    const x = 470, y = 60, w = 660, h = 330;
    // khung màn hình LED lớn
    c.save(); c.shadowColor = this.modeColor; c.shadowBlur = 40; c.fillStyle = '#050314'; rr(c, x - 14, y - 14, w + 28, h + 28, 28); c.fill(); c.restore();
    c.fillStyle = lin(c, x, y, x + w, y + h, [[0, '#130a3a'], [1, '#2a0d4f']]); rr(c, x, y, w, h, 18); c.fill();
    c.save(); rr(c, x, y, w, h, 18); c.clip();
    // hoa văn LED chuyển động
    for (let i = 0; i < 14; i++) { c.strokeStyle = rgba(this.modeColor, 0.08 + 0.06 * Math.sin(t * 2 + i)); c.lineWidth = 18; c.beginPath(); c.arc(x + w / 2, y + h + 120, 80 + i * 40 + (t * 40) % 40, Math.PI, TAU); c.stroke(); }
    c.fillStyle = 'rgba(255,255,255,.035)'; for (let yy = y; yy < y + h; yy += 4) c.fillRect(x, yy, w, 1);
    const cxs = x + w / 2;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (this.phase === 'feedback' && this.cards.length) this.drawRevealCards(c, t, now, x, y, w, h);
    else {
      const age = (now - (this.screen.at || 0)) / 1000; const pop = ease(age * 3);
      c.save(); c.translate(cxs, y + 120); c.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
      const s = fitText(c, this.screen.title, w - 60, 74);
      c.fillStyle = '#fff'; c.shadowColor = this.modeColor; c.shadowBlur = 24; c.fillText(this.screen.title, 0, 0); c.restore();
      if (this.screen.sub) { c.shadowBlur = 0; fitText(c, this.screen.sub, w - 80, 34, 800); c.fillStyle = '#ffe14d'; c.fillText(this.screen.sub, cxs, y + 190); }
      if (this.screen.big !== '') { const v = this.screen.big; const urgent = +v <= 5; c.font = `900 ${urgent ? 92 : 80}px system-ui, sans-serif`; c.fillStyle = urgent ? (Math.sin(t * 12) > 0 ? '#ff2d55' : '#fff') : '#6ef3ff'; c.shadowColor = c.fillStyle; c.shadowBlur = 20; c.fillText(v, cxs, y + 270); c.shadowBlur = 0; }
      else if (this.phase === 'lobby') { c.font = '700 28px system-ui'; c.fillStyle = 'rgba(255,255,255,.8)'; c.fillText('Quét mã QR để vào phòng', cxs, y + 265); }
    }
    c.restore();
  }
  drawRevealCards(c, t, now, x, y, w, h) {
    const n = this.cards.length; const cols = n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3); const rows = Math.ceil(n / cols);
    const cw = (w - 30) / cols - 12, ch = (h - 30) / rows - 12;
    this.cards.forEach((cd, i) => {
      const gx = x + 15 + (i % cols) * (cw + 12) + 6, gy = y + 15 + Math.floor(i / cols) * (ch + 12) + 6;
      const k = ease((now - cd.at) / 600); const flip = Math.cos(k * Math.PI); // 1 → -1
      c.save(); c.translate(gx + cw / 2, gy + ch / 2); c.scale(Math.abs(flip) || 0.01, 1);
      if (flip > 0) { c.fillStyle = lin(c, 0, -ch / 2, 0, ch / 2, [[0, '#3b1d7a'], [1, '#1c0d46']]); rr(c, -cw / 2, -ch / 2, cw, ch, 14); c.fill(); c.strokeStyle = cd.color; c.lineWidth = 4; c.stroke(); c.fillStyle = '#ffe14d'; c.font = `900 ${Math.min(ch * 0.6, 70)}px system-ui`; c.fillText('?', 0, 4); }
      else {
        c.save(); c.shadowColor = cd.color; c.shadowBlur = 24 * (0.6 + 0.4 * Math.sin(t * 4)); c.fillStyle = '#fffdf5'; rr(c, -cw / 2, -ch / 2, cw, ch, 14); c.fill(); c.restore();
        c.fillStyle = cd.color; rr(c, -cw / 2, -ch / 2, cw, Math.min(30, ch * 0.24), 14); c.fill(); c.fillRect(-cw / 2, -ch / 2 + 14, cw, Math.min(16, ch * 0.1));
        drawIcon(c, cd.icon, -cw / 2 + 18, -ch / 2 + Math.min(15, ch * 0.12), 9, '#fff');
        c.fillStyle = '#fff'; fitText(c, 'Đội ' + cd.teamName, cw - 50, 16, 800); c.textAlign = 'left'; c.fillText('Đội ' + cd.teamName, -cw / 2 + 32, -ch / 2 + Math.min(15, ch * 0.12)); c.textAlign = 'center';
        c.fillStyle = '#2a0f4a'; fitText(c, cd.word.toUpperCase(), cw - 20, Math.min(ch * 0.34, 46)); c.fillText(cd.word.toUpperCase(), 0, ch * 0.04);
        c.fillStyle = cd.correct ? '#0f9d58' : '#b45309'; fitText(c, `${cd.correct}/${cd.total} bạn đoán đúng`, cw - 20, Math.min(ch * 0.15, 20), 700); c.fillText(`${cd.correct}/${cd.total} bạn đoán đúng`, 0, ch * 0.32);
      }
      c.restore();
    });
  }
  drawStageFloor(c, t, now) {
    const cx = 800, cy = 660, rx = 460, ry = 118;
    c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(cx, cy + 40, rx + 30, ry + 26, 0, 0, TAU); c.fill();
    // thành bục
    c.fillStyle = lin(c, 0, cy, 0, cy + 44, [[0, '#2b1660'], [1, '#13082e']]); c.beginPath(); c.ellipse(cx, cy + 30, rx, ry, 0, 0, Math.PI); c.lineTo(cx - rx, cy); c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true); c.fill();
    // đèn LED viền chạy
    for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI; const on = (Math.floor(t * 10) + i) % 8 < 3; c.fillStyle = on ? this.modeColor : 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(cx + Math.cos(a) * rx, cy + 16 + Math.sin(a) * ry, on ? 5 : 3.5, 0, TAU); c.fill(); }
    // mặt sàn bóng
    c.fillStyle = rad(c, cx, cy - 20, rx, [[0, '#4a2a8f'], [0.6, '#2d1767'], [1, '#1b0c44']]); c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, 0, TAU); c.fill();
    c.strokeStyle = rgba(this.modeColor, 0.5); c.lineWidth = 3; [0.75, 0.48].forEach(k => { c.beginPath(); c.ellipse(cx, cy, rx * k, ry * k, 0, 0, TAU); c.stroke(); });
    c.save(); c.globalAlpha = 0.25; c.translate(cx, cy); c.scale(1, ry / rx); c.rotate(t * 0.2); for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.fillStyle = i % 2 ? '#ffffff' : this.modeColor; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, rx * 0.45, 0, TAU / 24); c.closePath(); c.fill(); } c.restore();
  }
  drawBox(c, t, now) {
    const { x, y } = this.boxPos(); const st = this.box.state; const age = (now - this.box.at) / 1000;
    const show = ['clue', 'guess', 'intro'].includes(this.phase);
    if (!show) return;
    const shake = st === 'shake' ? Math.sin(age * 60) * 8 * (0.4 + age) : 0;
    c.save(); c.translate(x + shake, y);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0, 6, 80, 16, 0, 0, TAU); c.fill();
    // bệ đỡ
    c.fillStyle = lin(c, 0, -40, 0, 0, [[0, '#ffe14d'], [1, '#c98a00']]); rr(c, -60, -40, 120, 40, 10); c.fill();
    // hộp
    const col = this.modeColor;
    c.fillStyle = lin(c, -70, -170, 70, -40, [[0, shade(col, 0.25)], [1, shade(col, -0.35)]]); rr(c, -68, -160, 136, 120, 14); c.fill();
    c.fillStyle = 'rgba(255,255,255,.18)'; rr(c, -60, -152, 40, 104, 10); c.fill();
    c.fillStyle = '#ffe14d'; c.fillRect(-10, -160, 20, 120);
    // nắp
    const lid = st === 'open' ? ease(age * 2.2) : 0;
    c.save(); c.globalAlpha = 1 - lid * 0.85; c.translate(-72 - lid * 30, -160 - lid * 70); c.rotate(-lid * 0.5); c.fillStyle = lin(c, 0, -26, 0, 0, [[0, shade(col, 0.4)], [1, shade(col, -0.2)]]); rr(c, 0, -26, 144, 28, 10); c.fill(); c.fillStyle = '#ffe14d'; c.fillRect(62, -26, 20, 28); c.restore();
    // ổ khóa
    if (st !== 'open' || lid < 0.3) { ball(c, 0, -96, 18, '#ffd23f'); c.strokeStyle = '#c98a00'; c.lineWidth = 5; c.beginPath(); c.arc(0, -112, 11, Math.PI, TAU); c.stroke(); c.fillStyle = '#5a3a00'; c.fillRect(-3, -100, 6, 10); }
    // thẻ bay ra, xoay và phát sáng (mặt sau có dấu ?)
    if (st === 'open') {
      const k = ease((age - 0.2) * 1.4); const cy2 = -160 - k * 150 + Math.sin(t * 2.5) * 6;
      c.save(); c.translate(0, cy2); c.rotate(Math.sin(t * 1.6) * 0.12); c.scale(Math.max(0.1, Math.abs(Math.cos(t * 1.2))), 1);
      c.shadowColor = '#ffe14d'; c.shadowBlur = 30; c.fillStyle = lin(c, 0, -60, 0, 60, [[0, '#4c1d95'], [1, '#2e1065']]); rr(c, -44, -60, 88, 120, 12); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = '#ffe14d'; c.lineWidth = 4; rr(c, -38, -54, 76, 108, 9); c.stroke();
      c.fillStyle = '#ffe14d'; c.font = '900 64px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 0, 4);
      c.restore();
      for (let i = 0; i < 6; i++) { const a = t * 2 + i; c.fillStyle = `rgba(255,230,120,${0.5 + 0.5 * Math.sin(t * 5 + i)})`; c.beginPath(); c.arc(Math.cos(a) * 80, cy2 + Math.sin(a) * 50, 3, 0, TAU); c.fill(); }
    }
    c.restore();
  }
  drawTeams(c, t, now) {
    const list = this.teams; if (!list.length) return;
    list.forEach((tm, i) => {
      const p = this.slot(i, list.length); const f = this.tfx.get(tm.team); const age = f ? (now - f.at) / 1000 : 9;
      c.save(); c.translate(p.x, p.y); c.scale(p.s, p.s);
      const w = p.w / p.s;
      // vùng sáng của đội
      if (f && f.kind === 'ok' && age < 1.5) { c.fillStyle = rgba(tm.color, 0.4 * (1 - age / 1.5)); c.beginPath(); c.ellipse(0, -60, w * 0.7, 120, 0, 0, TAU); c.fill(); }
      // bục
      c.fillStyle = lin(c, 0, -30, 0, 50, [[0, shade(tm.color, 0.1)], [1, shade(tm.color, -0.55)]]); rr(c, -w / 2, -24, w, 64, 14); c.fill();
      c.fillStyle = shade(tm.color, 0.35); rr(c, -w / 2, -30, w, 14, 7); c.fill();
      // linh vật + biểu tượng
      drawMascot(c, -w / 2 + 40, -30, 0.9, t, tm.color, tm.icon, i, f && f.kind === 'ok' && age < 2 ? 1 : 0);
      if (f && f.kind === 'foul' && age < 1.6) { c.fillStyle = '#ff2d55'; c.font = '900 26px system-ui'; c.textAlign = 'center'; c.fillText('!', -w / 2 + 40, -112 - age * 20); }
      if (f && f.kind === 'swap' && age < 2.5) { c.strokeStyle = '#ffe14d'; c.lineWidth = 4; c.beginPath(); c.arc(-w / 2 + 40, -60, 44, t * 6, t * 6 + 4); c.stroke(); }
      // tên đội
      c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; fitText(c, tm.name, w - 90, 22, 900); c.fillText(tm.name, -w / 2 + 80, -2);
      // điểm
      c.fillStyle = '#ffe14d'; fitText(c, String(tm.score ?? 0), w - 90, 20, 900); c.fillText(String(tm.score ?? 0), -w / 2 + 80, 22);
      // thanh tiến độ người đoán đúng
      const tot = tm.total || 0; if (tot) {
        const bw = w - 24; c.fillStyle = 'rgba(0,0,0,.35)'; rr(c, -bw / 2, 30, bw, 10, 5); c.fill();
        c.fillStyle = '#7CFFB2'; rr(c, -bw / 2, 30, bw * (tm.correct || 0) / tot, 10, 5); c.fill();
      }
      // đèn gợi ý: mỗi gợi ý một chấm sáng
      for (let k = 0; k < (tm.clues || 0); k++) { c.fillStyle = f && f.kind === 'clue' && age < 0.6 && k === tm.clues - 1 ? '#fff' : '#6ef3ff'; c.beginPath(); c.arc(w / 2 - 16 - k * 16, -2, 5, 0, TAU); c.fill(); }
      c.restore();
    });
  }
  drawBeams(c, t, now) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const beams = 6; const target = this.shot === 'mc' ? 640 : this.shot === 'box' ? 1000 : 800;
    for (let i = 0; i < beams; i++) {
      const sx = 160 + i * 256; const sw = Math.sin(t * (0.5 + i * 0.1) + i) * 260;
      const tx = (this.phase === 'results' ? 800 + sw * 1.4 : lerp(target, 800 + sw, 0.5)); const ty = 700;
      const col = i % 2 ? this.modeColor : '#ffe9a8';
      const g = c.createLinearGradient(sx, 0, tx, ty); g.addColorStop(0, rgba(col.startsWith('#') ? col : '#ffffff', 0.22)); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(sx - 8, 18); c.lineTo(sx + 8, 18); c.lineTo(tx + 90, ty); c.lineTo(tx - 90, ty); c.closePath(); c.fill();
    }
    c.restore();
  }
  drawParts(c, dt) {
    this.parts = this.parts.filter(p => p.life > 0);
    for (const p of this.parts) {
      p.x += p.vx; p.y += p.vy; p.vy += p.conf ? 0.02 : 0.25; p.life -= dt * (p.conf ? 0.35 : 1.1);
      c.globalAlpha = clamp(p.life, 0, 1); c.fillStyle = p.col;
      if (p.conf) { p.rot += 0.1; c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); c.restore(); }
      else if (p.star) drawIcon(c, 'star', p.x, p.y, p.r * 1.6, p.col);
      else { c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1;
  }
  drawBubble(c, now) {
    const b = this.say_; if (!b || now > b.until) return;
    const x = 560, y = 430; c.font = '800 24px system-ui, sans-serif';
    const words = b.text.split(' '); const lines = []; let cur = '';
    for (const w of words) { const n = cur ? cur + ' ' + w : w; if (c.measureText(n).width > 360) { lines.push(cur); cur = w; } else cur = n; } if (cur) lines.push(cur);
    const bw = Math.min(400, Math.max(...lines.map(l => c.measureText(l).width)) + 40); const bh = lines.length * 32 + 24;
    // bong bóng bên trái MC, luôn nằm trong vùng nhìn thấy
    const tr = c.getTransform(); const minX = (20 - tr.e) / tr.a, minY = (90 - tr.f) / tr.d;
    const bx = Math.max(minX, x - bw); const by = Math.max(minY, y - bh / 2);
    c.fillStyle = '#ffffff'; c.strokeStyle = '#2a0f4a'; c.lineWidth = 4; rr(c, bx, by, bw, bh, 18); c.fill(); c.stroke();
    const ty = clamp(y, by + 16, by + bh - 16);
    c.beginPath(); c.moveTo(bx + bw - 2, ty - 12); c.lineTo(bx + bw + 26, ty + 4); c.lineTo(bx + bw - 2, ty + 12); c.closePath(); c.fill();
    c.fillStyle = '#2a0f4a'; c.textAlign = 'left'; c.textBaseline = 'top'; lines.forEach((l, i) => c.fillText(l, bx + 20, by + 14 + i * 32));
  }
  drawBanner(c, now) {
    const b = this.banner; const cv = this.cv; const k = ease((now - b.at) / 400) * (1 - ease((now - b.until + 400) / 400));
    const w = cv.width * (1 - this.panelT); const h = Math.max(60, cv.height * 0.1);
    c.save(); c.globalAlpha = k; c.translate(w / 2, cv.height * 0.42); c.rotate(-0.03); c.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
    c.fillStyle = b.color; c.shadowColor = b.color; c.shadowBlur = 30; c.fillRect(-w * 0.45, -h / 2, w * 0.9, h); c.shadowBlur = 0;
    c.fillStyle = '#1a0b3d'; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = h * 0.45; c.font = `900 ${s}px system-ui`; while (c.measureText(b.text).width > w * 0.85 && s > 14) { s -= 2; c.font = `900 ${s}px system-ui`; } c.fillText(b.text, 0, 2);
    c.restore();
  }
}

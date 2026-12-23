// Danh mục trò chơi: nhân vật đại diện và thiết lập mặc định của phòng
'use strict';
const C = require('../../public/js/shared/taboo.mjs');

const LOOKS = {
  avatars: Object.fromEntries(Object.entries(C.AVATARS).map(([k, v]) => [k, v.name])),
  colors: ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'],
};
function sanitizeLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const idx = (v, n, d) => { v = Math.floor(+v); return Number.isFinite(v) ? Math.max(0, Math.min(n - 1, v)) : d; };
  return { avatar: Object.prototype.hasOwnProperty.call(C.AVATARS, l.avatar) ? l.avatar : 'bunny', color: idx(l.color, LOOKS.colors.length, 0) };
}

const DEFAULT_SETTINGS = {
  minutes: 6,                // thời lượng dự kiến
  rounds: 5,                 // số lượt chơi (mỗi lượt: gợi ý 15 s → suy luận 25 s → công bố 10 s)
  teamSize: 5,               // số thành viên mong muốn mỗi đội (4–6)
  teamCount: 0,              // số đội cố định (0 = tự tính theo sĩ số)
  clueSec: 15,
  guessSec: 25,
  modes: ['taboo', 'example', 'three', 'code', 'image', 'rush'],   // các chế độ giáo viên chọn, dùng lần lượt
  events: true,              // tình huống bất ngờ: vòng ba từ, đổi vai
  className: '',
  voice: true,               // MC robot nói bằng giọng tiếng Việt trên màn chiếu
  speedBonus: false,         // thưởng tốc độ nhỏ (tối đa 20%) – mặc định tắt để đề cao hiểu bài
  showLeaderboard: true,
  requireStudentCode: false,
};

module.exports = { LOOKS, sanitizeLook, DEFAULT_SETTINGS };

// Chế độ tự luyện: một học sinh đoán từ khóa từ gợi ý tự động của MC (máy chủ chấm, không có bạn ảo, không lưu vào lịch sử lớp)
import { $, esc, api } from './common.js';
import * as T from './shared/taboo.mjs';

const code = new URLSearchParams(location.search).get('ma') || '';
const main = $('#main');
async function start() {
  let d; try { d = await api(`/api/practice/${encodeURIComponent(code)}`); } catch (e) { main.innerHTML = `<div class="panel holo center"><h2>Không mở được bài tự luyện</h2><p>${esc(e.message)}</p></div>`; return; }
  main.innerHTML = `<div class="panel holo stack center"><h2>${esc(d.title)}</h2><p class="muted">${d.cards} thẻ từ khóa${[d.subject, d.grade].filter(Boolean).length ? ' • ' + esc([d.subject, d.grade].filter(Boolean).join(' • ')) : ''}</p>
    <div>${d.modes.map(m => `<i class="mode-chip" style="--mc:${T.MODES[m]?.color}">${esc(T.MODES[m]?.name || '')}</i>`).join(' ')}</div>
    <p>MC robot sẽ đưa gợi ý từng bước (gợi ý mẫu → giải thích đã che từ khóa → số tiếng và chữ cái đầu). Em đoán từ khóa, tối đa 3 lần mỗi thẻ, và xem giải thích sau mỗi thẻ.</p>
    <a class="btn neon xl" href="/play?tuhoc=${encodeURIComponent(code)}">Bắt đầu tự luyện</a>
    <p class="muted small">Không cần tài khoản. Kết quả chỉ gửi cho thầy cô đã chia sẻ đường link này.</p></div>`;
}
start();

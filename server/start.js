// Điểm khởi động: khôi phục dữ liệu từ PostgreSQL (nếu có DATABASE_URL) rồi mới chạy máy chủ
'use strict';
const persist = require('./persist');
(async () => {
  const ok = await persist.restore();
  require('./index.js');
  if (ok) persist.start(require('./db').db);
})();

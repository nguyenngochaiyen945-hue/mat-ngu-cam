// Nhân vật đại diện của học sinh (SVG) và đạo cụ gameshow nhận được khi đoán đúng. Tất cả nguyên bản.
import { AVATARS } from './shared/taboo.mjs';

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
};
export const COLORS = ['#ff5fa2', '#3fa9f5', '#ffc83d', '#7ee06a', '#a855f7', '#ff7a3d', '#22d3c5', '#ff4b5c'];
// vật phẩm vẽ chồng lên nhân vật (theo khung 100×100)
const ITEM_SVG = {
  card: `<path d="M38 84 L50 70 L62 84" stroke="#c8102e" stroke-width="3" fill="none"/><rect x="38" y="82" width="24" height="17" rx="3" fill="#fff" stroke="#c8102e" stroke-width="2"/><rect x="41" y="85" width="7" height="8" fill="#5f8bff"/><path d="M51 87 H59 M51 91 H57" stroke="#333" stroke-width="1.6"/>`,
  headset: `<path d="M18 56 Q18 18 50 18 Q82 18 82 56" stroke="#2b2f42" stroke-width="6" fill="none"/><rect x="11" y="48" width="13" height="20" rx="6" fill="#2b2f42"/><rect x="76" y="48" width="13" height="20" rx="6" fill="#2b2f42"/><path d="M18 66 Q22 80 38 78" stroke="#2b2f42" stroke-width="3" fill="none"/><circle cx="39" cy="78" r="3.5" fill="#ff3b5c"/>`,
  lens: `<circle cx="80" cy="72" r="11" fill="#bfeaff" fill-opacity=".55" stroke="#1f3d8b" stroke-width="3.5"/><path d="M87 80 L96 90" stroke="#1f3d8b" stroke-width="5" stroke-linecap="round"/><path d="M75 68 Q78 65 82 66" stroke="#fff" stroke-width="2" fill="none"/>`,
  pen: `<g transform="rotate(-35 16 80)"><rect x="12" y="62" width="8" height="30" rx="2" fill="#ff3b5c" stroke="#7a0a1e" stroke-width="1.5"/><path d="M12 92 L16 100 L20 92 Z" fill="#ffe0b0" stroke="#7a0a1e" stroke-width="1.2"/><rect x="12" y="62" width="8" height="5" fill="#ffd34d"/></g>`,
  mic: `<rect x="84" y="20" width="12" height="18" rx="6" fill="#ffd34d" stroke="#9a6a00" stroke-width="2"/><path d="M90 38 L90 50" stroke="#555" stroke-width="3"/><path d="M85 26 H95 M85 31 H95" stroke="#9a6a00" stroke-width="1.2"/>`,
  crown: `<path d="M32 30 L30 10 L40 20 L50 6 L60 20 L70 10 L68 30Z" fill="#ffc928" stroke="#c98a00" stroke-width="2"/><circle cx="50" cy="22" r="3" fill="#ff4b5c"/>`,
};
const ITEM_ORDER_DRAW = ['card', 'pen', 'lens', 'mic', 'headset', 'crown'];
export function avatarSvg(key, size = 64, color, items = []) {
  const A = AVATARS[key] || AVATARS.bunny; const base = A.color; const dark = shade(base, -0.35); const ring = color || '#ffffff';
  const eyes = `<circle cx="38" cy="54" r="5" fill="#2a1a2e"/><circle cx="62" cy="54" r="5" fill="#2a1a2e"/><circle cx="40" cy="52" r="1.8" fill="#fff"/><circle cx="64" cy="52" r="1.8" fill="#fff"/>`;
  const cheeks = `<ellipse cx="30" cy="64" rx="6" ry="4" fill="#ff8fb0" opacity=".6"/><ellipse cx="70" cy="64" rx="6" ry="4" fill="#ff8fb0" opacity=".6"/>`;
  const smile = `<path d="M44 66 Q50 72 56 66" stroke="#2a1a2e" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  let ears = '', extra = '', head = `<circle cx="50" cy="58" r="30" fill="url(#hg${key})"/>`;
  switch (key) {
    case 'bunny': ears = `<ellipse cx="36" cy="20" rx="9" ry="22" fill="${base}"/><ellipse cx="64" cy="20" rx="9" ry="22" fill="${base}"/><ellipse cx="36" cy="22" rx="4.5" ry="15" fill="#ff8fb0"/><ellipse cx="64" cy="22" rx="4.5" ry="15" fill="#ff8fb0"/>`; extra = `<ellipse cx="50" cy="62" rx="4" ry="3" fill="#ff5f8f"/>`; break;
    case 'bear': ears = `<circle cx="27" cy="34" r="11" fill="${base}"/><circle cx="73" cy="34" r="11" fill="${base}"/><circle cx="27" cy="34" r="6" fill="${dark}"/><circle cx="73" cy="34" r="6" fill="${dark}"/>`; extra = `<ellipse cx="50" cy="66" rx="12" ry="9" fill="#f2d2a9"/><ellipse cx="50" cy="62" rx="4.5" ry="3.2" fill="#2a1a2e"/>`; break;
    case 'cat': ears = `<path d="M24 44 L28 16 L46 32 Z" fill="${base}"/><path d="M76 44 L72 16 L54 32 Z" fill="${base}"/><path d="M29 36 L31 23 L40 31 Z" fill="#ff8fb0"/><path d="M71 36 L69 23 L60 31 Z" fill="#ff8fb0"/>`; extra = `<path d="M47 62 L53 62 L50 65 Z" fill="#ff5f8f"/><path d="M20 62 L34 63 M20 68 L34 66 M80 62 L66 63 M80 68 L66 66" stroke="#8a5a3b" stroke-width="1.5"/>`; break;
    case 'pup': ears = `<ellipse cx="22" cy="52" rx="10" ry="20" fill="${dark}" transform="rotate(18 22 52)"/><ellipse cx="78" cy="52" rx="10" ry="20" fill="${dark}" transform="rotate(-18 78 52)"/>`; extra = `<ellipse cx="50" cy="63" rx="5" ry="3.5" fill="#2a1a2e"/><path d="M50 70 Q50 78 55 76" stroke="#ff5f8f" stroke-width="4" fill="none" stroke-linecap="round"/>`; break;
    case 'frog': head = `<ellipse cx="50" cy="62" rx="34" ry="26" fill="url(#hg${key})"/>`; ears = `<circle cx="34" cy="38" r="13" fill="${base}"/><circle cx="66" cy="38" r="13" fill="${base}"/><circle cx="34" cy="38" r="8" fill="#fff"/><circle cx="66" cy="38" r="8" fill="#fff"/>`; break;
    case 'chick': ears = `<path d="M46 26 Q50 12 54 26" fill="${base}" stroke="${dark}" stroke-width="2"/>`; extra = `<path d="M44 62 L56 62 L50 70 Z" fill="#ff8a1c"/>`; break;
    case 'panda': ears = `<circle cx="27" cy="33" r="11" fill="#2a2a33"/><circle cx="73" cy="33" r="11" fill="#2a2a33"/>`; extra = `<ellipse cx="37" cy="55" rx="9" ry="11" fill="#2a2a33" transform="rotate(-20 37 55)"/><ellipse cx="63" cy="55" rx="9" ry="11" fill="#2a2a33" transform="rotate(20 63 55)"/><ellipse cx="50" cy="64" rx="4.5" ry="3" fill="#2a1a2e"/>`; break;
    case 'fox': ears = `<path d="M22 46 L26 14 L46 32 Z" fill="${base}"/><path d="M78 46 L74 14 L54 32 Z" fill="${base}"/><path d="M28 36 L29 22 L39 31 Z" fill="#fff"/><path d="M72 36 L71 22 L61 31 Z" fill="#fff"/>`; extra = `<path d="M22 62 Q50 92 78 62 Q64 70 50 70 Q36 70 22 62 Z" fill="#fff"/><ellipse cx="50" cy="66" rx="4" ry="3" fill="#2a1a2e"/>`; break;
  }
  const eyeBlock = key === 'frog' ? `<circle cx="34" cy="39" r="4" fill="#2a1a2e"/><circle cx="66" cy="39" r="4" fill="#2a1a2e"/>` + cheeks + `<path d="M38 70 Q50 78 62 70" stroke="#1e7a33" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : key === 'panda' ? `<circle cx="38" cy="54" r="3.5" fill="#fff"/><circle cx="62" cy="54" r="3.5" fill="#fff"/>` + cheeks + smile : eyes + cheeks + (key === 'chick' ? '' : smile);
  const acc = ITEM_ORDER_DRAW.filter(k => (items || []).includes(k)).map(k => ITEM_SVG[k]).join('');
  return `<svg class="av-svg" width="${size}" height="${size}" viewBox="0 0 100 104" aria-hidden="true"><defs><radialGradient id="hg${key}" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="${shade(base, 0.45)}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs><circle cx="50" cy="54" r="46" fill="${ring}" opacity=".9"/>${ears}${head}${extra}${eyeBlock}${acc}</svg>`;
}
const avImgCache = new Map();
export function avatarImage(key, color, items = []) {
  const k = key + '|' + (color || '') + '|' + items.join(','); if (avImgCache.has(k)) return avImgCache.get(k);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(avatarSvg(key, 128, color, items).replace('class="av-svg" ', 'xmlns="http://www.w3.org/2000/svg" '));
  avImgCache.set(k, img); return img;
}
// khung canvas tự co giãn theo phần tử chứa
export function makeCanvas(el) {
  const cv = document.createElement('canvas'); cv.className = 'fx-canvas'; el.appendChild(cv);
  const ctx = cv.getContext('2d'); const st = { w: 0, h: 0, dpr: 1 };
  const fit = () => { const r = el.getBoundingClientRect(); st.dpr = Math.min(2, window.devicePixelRatio || 1); st.w = Math.max(1, r.width); st.h = Math.max(1, r.height); cv.width = Math.round(st.w * st.dpr); cv.height = Math.round(st.h * st.dpr); cv.style.width = st.w + 'px'; cv.style.height = st.h + 'px'; ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0); st.onResize?.(); };
  new ResizeObserver(fit).observe(el); fit();
  return { cv, ctx, st };
}

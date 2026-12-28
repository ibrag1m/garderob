// Увеличение манекена: двумя пальцами или кнопкой. Одним пальцем увеличенное двигают, двойное касание возвращает как было.
const MAX = 4, fingers = new Map();
let s = 1, x = 0, y = 0, used = false, tapAt = 0, last = null;
const stage = () => document.querySelector('.show .stage'), doll = () => stage()?.querySelector('.shot, .fig');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function paint(soft = false) {
  const box = stage(), el = doll();
  if (!el) return;
  s = clamp(s, 1, MAX); if (s < 1.03) s = 1;
  const mx = Math.max(0, (el.offsetWidth * s - box.clientWidth) / 2), my = Math.max(0, (el.offsetHeight * s - box.clientHeight) / 2);
  x = clamp(x, -mx, mx); y = clamp(y, -my, my);
  el.style.transition = soft ? 'transform .28s ease-out' : 'none';
  el.style.transform = s === 1 ? '' : `translate(${x}px,${y}px) scale(${s})`;
  const on = s > 1, b = document.querySelector('.show .loupe');
  box.classList.toggle('zoomed', on);
  b?.setAttribute('aria-pressed', on); b?.setAttribute('aria-label', on ? 'Вернуть обычный размер' : 'Увеличить');
}
/** Экран перерисован: новая картинка показывается в обычном размере. */
export function reset() { s = 1; x = y = 0; fingers.clear(); last = null; }
export function toggle() {
  if (s > 1) { s = 1; x = y = 0; } else { s = 2.2; x = 0; y = (doll()?.offsetHeight ?? 0) * 0.15 * s; } // сначала показываем грудь и плечи
  paint(true);
}
/** Середина между пальцами относительно центра витрины и расстояние между ними. */
function grip() {
  const r = stage().getBoundingClientRect(), p = [...fingers.values()], q = p[1] ?? p[0];
  return { n: p.length, x: (p[0].x + q.x) / 2 - r.left - r.width / 2, y: (p[0].y + q.y) / 2 - r.top - r.height / 2, d: Math.hypot(p[0].x - q.x, p[0].y - q.y) };
}
addEventListener('pointerdown', (e) => {
  if (e.isPrimary) { fingers.clear(); used = false; }
  if (fingers.size > 1 || !e.target.closest?.('.show .stage')) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); last = grip();
  if (fingers.size > 1) used = true;
});
addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (!f || !stage()) return;
  f.x = e.clientX; f.y = e.clientY;
  if (fingers.size < 2 && (s === 1 || Math.hypot(f.x - f.x0, f.y - f.y0) < 6)) return;
  used = true;
  const g = grip(), was = s;
  if (g.n > 1 && last.d > 0) s = clamp(s * (g.d / last.d), 1, MAX);
  x = g.x - (last.x - x) * (s / was); y = g.y - (last.y - y) * (s / was);
  last = g; paint();
});
const up = (e) => {
  if (!fingers.delete(e.pointerId)) return;
  if (fingers.size) { last = grip(); return; }
  if (e.type !== 'pointerup' || used || s === 1) return;
  if (e.timeStamp - tapAt < 320) { toggle(); used = true; tapAt = 0; } else tapAt = e.timeStamp;
};
addEventListener('pointerup', up); addEventListener('pointercancel', up);
// После жеста и пока увеличено касания не открывают шкаф.
addEventListener('click', (e) => { if ((used || s > 1) && e.detail && e.target.closest?.('.show .stage')) { used = false; e.stopPropagation(); e.preventDefault(); } }, true);

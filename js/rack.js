// Шкаф: вещи на вешалках едут за пальцем, качаются по инерции и останавливаются по одной посередине.
let raf = 0, off = null, api = null;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function stop() { cancelAnimationFrame(raf); raf = 0; off?.abort(); off = api = null; }
/** Касание: true, если вещь уже посередине и её можно надевать. Иначе она подъезжает. */
export const tap = (id) => api?.tap(id) ?? false;

export function start(root, { at = 0, load, show }) {
  stop();
  const els = [...root.querySelectorAll('.hang')], last = els.length - 1, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { signal } = (off = new AbortController());
  let p = clamp(at, 0, last), goal = p, v = 0, sway = 0, sv = 0, prev = 0, drag = null, moved = false, shown = -1;
  const wide = () => root.clientWidth * 0.38;
  function paint() {
    const s1 = wide(), s2 = root.clientWidth * 0.16;
    els.forEach((e, i) => {
      const d = i - p, q = Math.abs(d), s = Math.sign(d), c = Math.min(1, q);
      e.style.visibility = q > 4 ? 'hidden' : '';
      if (q > 4) return;
      load(e.querySelector('img'));
      e.style.transform = `translateX(${s * (q < 1 ? q * s1 : s1 + (q - 1) * s2)}px) translateZ(${-c * 150}px) rotateY(${-s * c * 58}deg) rotateZ(${clamp(sway * (1 - c * 0.45), -13, 13)}deg)`;
      e.style.zIndex = 50 - Math.round(q * 10);
      e.style.filter = `brightness(${1.06 - c * 0.45})`;
      e.style.opacity = clamp(4 - q, 0, 1);
    });
    const n = clamp(Math.round(p), 0, last);
    if (n !== shown) { shown = n; show(els[n].dataset.id); }
  }
  function frame(t) {
    const dt = clamp((t - (prev || t - 16)) / 1000, 0.001, 0.034), was = v; prev = t;
    if (!drag) { v += ((goal - p) * 130 - v * 21) * dt; p += v * dt; }
    if (!calm) { sv += (-62 * sway - 3.4 * sv + clamp((v - was) / dt, -14, 14) * 3.2) * dt; sway += sv * dt; }
    if (!drag && Math.abs(goal - p) < 0.002 && Math.abs(v) < 0.02 && Math.abs(sway) < 0.05 && Math.abs(sv) < 0.3) { p = goal; v = sway = sv = 0; paint(); raf = 0; return; }
    paint(); raf = requestAnimationFrame(frame);
  }
  const run = () => { if (!raf) { prev = 0; raf = requestAnimationFrame(frame); } };
  const go = (n) => { goal = clamp(n, 0, last); if (calm) { p = goal; paint(); } else run(); };
  root.addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; moved = false; drag = { x: e.clientX, p, t: e.timeStamp, lx: e.clientX }; v = 0; }, { signal });
  addEventListener('pointermove', (e) => {
    if (!drag || !e.isPrimary) return;
    if (Math.abs(e.clientX - drag.x) > 7) moved = true;
    if (!moved) return;
    const dt = Math.max(1, e.timeStamp - drag.t) / 1000;
    v = v * 0.6 + 0.4 * (-(e.clientX - drag.lx) / wide() / dt); drag.t = e.timeStamp; drag.lx = e.clientX;
    p = clamp(drag.p - (e.clientX - drag.x) / wide(), -0.35, last + 0.35); run();
  }, { signal });
  const up = (e) => { if (!drag || !e.isPrimary) return; if (e.timeStamp - drag.t > 90) v = 0; drag = null; go(moved ? Math.round(p + clamp(v * 0.2, -4, 4)) : goal); };
  addEventListener('pointerup', up, { signal }); addEventListener('pointercancel', up, { signal });
  root.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); go(goal + d); els[goal].focus({ preventScroll: true }); } }, { signal });
  addEventListener('resize', paint, { signal });
  api = { tap(id) { if (moved) { moved = false; return false; } const n = els.findIndex((e) => e.dataset.id === id); if (n === goal && Math.abs(p - n) < 0.3) return true; go(n); return false; } };
  paint();
}

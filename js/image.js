// Работа с фото прямо на телефоне: уменьшить, убрать ровный фон, определить цвет.
import { nearestColor, lab } from './core.js';

export async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Не получилось открыть это фото.');
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
export function draw(img, max) {
  const w = img.naturalWidth ?? img.width, h = img.naturalHeight ?? img.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Не получилось сохранить картинку.'))), type, q));
export async function jpeg(c, q = 0.82) {
  const b = document.createElement('canvas');
  b.width = c.width; b.height = c.height;
  const x = b.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, b.width, b.height); x.drawImage(c, 0, 0);
  return toBlob(b, 'image/jpeg', q);
}

/** Чистая функция: стирает фон, который касается края. Возвращает false, если фон пёстрый. */
export function strip(data, W, H) {
  const N = W * H, edge = [];
  let clear = 0;
  for (let x = 0; x < W; x++) edge.push(x, (H - 1) * W + x);
  for (let y = 1; y < H - 1; y++) edge.push(y * W, y * W + W - 1);
  for (const p of edge) if (data[p * 4 + 3] < 20) clear++;
  if (clear > edge.length * 0.3) return true; // фон уже убран, например айфоном
  const med = (k) => edge.map((p) => data[p * 4 + k]).sort((a, b) => a - b)[edge.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const dist = (p) => Math.hypot(data[p * 4] - bg[0], data[p * 4 + 1] - bg[1], data[p * 4 + 2] - bg[2]);
  if (edge.filter((p) => dist(p) < 40).length < edge.length * 0.7) return false;
  // на чисто белом фоне стираем осторожнее, чтобы не съесть белую вещь
  const white = Math.min(...bg) > 244, seed = white ? 12 : 30, near = white ? 12 : 26;
  const gone = new Uint8Array(N), stack = [];
  for (const p of edge) if (!gone[p] && dist(p) < seed) { gone[p] = 1; stack.push(p); }
  while (stack.length) {
    const p = stack.pop(), x = p % W, d0 = dist(p);
    for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
      if (q < 0 || q >= N || gone[q]) continue;
      const d = dist(q);
      if (d < near || (!white && d < 55 && Math.abs(d - d0) < 4)) { gone[q] = 1; stack.push(q); }
    }
  }
  const comp = islands(gone, W, H);
  let kept = 0;
  for (let p = 0; p < N; p++) {
    if (gone[p] || !comp[p]) { data[p * 4 + 3] = 0; continue; }
    kept++;
    const x = p % W;
    if ((x && gone[p - 1]) || (x < W - 1 && gone[p + 1]) || gone[p - W] || gone[p + W]) {
      const a = Math.max(0.15, Math.min(1, dist(p) / 90));
      for (let k = 0; k < 3; k++) data[p * 4 + k] = Math.max(0, Math.min(255, (data[p * 4 + k] - (1 - a) * bg[k]) / a));
      data[p * 4 + 3] = Math.round(a * 255);
    }
  }
  return kept > N * 0.02 && kept < N * 0.97;
}
/** Отмечает крупные куски, мелкий мусор вокруг вещи отбрасывает. */
function islands(gone, W, H) {
  const N = W * H, id = new Int32Array(N), size = [0];
  for (let s = 0; s < N; s++) {
    if (gone[s] || id[s]) continue;
    const n = size.length, st = [s];
    let c = 0;
    id[s] = n;
    while (st.length) {
      const p = st.pop(), x = p % W;
      c++;
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !gone[q] && !id[q]) { id[q] = n; st.push(q); }
    }
    size.push(c);
  }
  const min = size.reduce((a, b) => Math.max(a, b), 0) * 0.03;
  return id.map((v) => (v && size[v] >= min ? 1 : 0));
}
/** Стереть остаток фона там, куда нажали. */
export function eraseAt(c, x, y) {
  const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data, W = c.width, N = d.length / 4;
  const s = Math.floor(y) * W + Math.floor(x);
  if (d[s * 4 + 3] < 20) return false;
  const c0 = [d[s * 4], d[s * 4 + 1], d[s * 4 + 2]], st = [s], seen = new Uint8Array(N);
  seen[s] = 1;
  while (st.length) {
    const p = st.pop(), px = p % W;
    d[p * 4 + 3] = 0;
    for (const q of [px ? p - 1 : -1, px < W - 1 ? p + 1 : -1, p - W, p + W]) {
      if (q >= 0 && q < N && !seen[q] && d[q * 4 + 3] > 0 && Math.hypot(d[q * 4] - c0[0], d[q * 4 + 1] - c0[1], d[q * 4 + 2] - c0[2]) < 32) { seen[q] = 1; st.push(q); }
    }
  }
  g.putImageData(im, 0, 0);
  return true;
}
export function trim(c) {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let l = c.width, t = c.height, r = -1, b = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3] > 16) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
  if (r < 0) return c;
  const o = document.createElement('canvas');
  o.width = r - l + 1; o.height = b - t + 1;
  o.getContext('2d', { willReadFrequently: true }).drawImage(c, -l, -t);
  return o;
}
export function mainColor(c, cut) {
  const s = draw(c, 120), { data } = s.getContext('2d').getImageData(0, 0, s.width, s.height), bins = new Map();
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
    if (!cut && (Math.abs(x / s.width - 0.5) > 0.22 || Math.abs(y / s.height - 0.5) > 0.22)) continue;
    const p = (y * s.width + x) * 4;
    if (data[p + 3] < 200) continue;
    const L = lab([data[p], data[p + 1], data[p + 2]]), k = L.map((v) => Math.round(v / 14)).join();
    const b = bins.get(k) ?? [0, 0, 0, 0];
    b[0]++; b[1] += data[p]; b[2] += data[p + 1]; b[3] += data[p + 2];
    bins.set(k, b);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  return top ? nearestColor([top[1] / top[0], top[2] / top[0], top[3] / top[0]]) : 'gray';
}
/** Белый фон по краям: так выглядит готовая картинка из Gemini. */
export function onWhite(data, W, H) {
  let n = 0, white = 0;
  const see = (p) => { n++; if (data[p * 4 + 3] > 250 && Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) > 240) white++; };
  for (let x = 0; x < W; x++) { see(x); see((H - 1) * W + x); }
  for (let y = 1; y < H - 1; y++) { see(y * W); see(y * W + W - 1); }
  return white > n * 0.85;
}
/** Фото -> картинка для гардероба. cut: фон убран, clean: это уже готовая картинка на белом. */
export async function prepare(file) {
  const img = await decode(file);
  const big = draw(img, 900), W = big.width, H = big.height, g = big.getContext('2d'), im = g.getImageData(0, 0, W, H);
  const white = onWhite(im.data, W, H), cut = strip(im.data, W, H);
  let c = big;
  if (cut) { g.putImageData(im, 0, 0); c = trim(big); }
  c = draw(c, 640);
  return { cut, clean: white && cut, color: mainColor(c, cut), blob: cut ? await toBlob(c, 'image/png') : await jpeg(c), original: await jpeg(draw(img, 1200)) };
}
/** Лист для Gemini одним файлом: слева пустой манекен в студии, справа все вещи образа на белом. */
export async function sheetOf(blobs, studio) {
  const man = await decode(studio), n = blobs.length, cols = n > 6 ? 3 : n > 2 ? 2 : 1, rows = Math.ceil(n / cols), S = 560, pad = 30;
  const c = document.createElement('canvas'), M = man.naturalWidth;
  c.width = M + cols * S; c.height = man.naturalHeight;
  const x = c.getContext('2d'), R = c.height / rows;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  x.drawImage(man, 0, 0);
  for (let i = 0; i < n; i++) {
    const im = await decode(blobs[i]), k = Math.min((S - pad * 2) / im.naturalWidth, (R - pad * 2) / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    x.drawImage(im, M + (i % cols) * S + (S - w) / 2, Math.floor(i / cols) * R + (R - h) / 2, w, h);
  }
  return toBlob(c, 'image/jpeg', 0.92);
}

/* ---- много вещей за один заход: раскладка на листе и разбор ответа по той же раскладке ---- */
const W = 2048, H = 1152, MAN = 648;
/** Клетки для n вещей, доли от ширины и высоты листа. man: слева место для манекена. */
export function cells(n, man) {
  const cols = man ? (n > 4 ? 3 : n > 1 ? 2 : 1) : n > 4 ? 3 : n > 3 ? 2 : n, rows = Math.ceil(n / cols), x0 = man ? MAN / W : 0;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + ((i % cols) * (1 - x0)) / cols, y: Math.floor(i / cols) / rows, w: (1 - x0) / cols, h: 1 / rows }));
}
function paper(w, h) {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = w; c.height = h; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high';
  return [c, x];
}
async function fit(x, blob, l, t, w, h) {
  const im = await decode(blob), k = Math.min(w / im.naturalWidth, h / im.naturalHeight), a = im.naturalWidth * k, b = im.naturalHeight * k;
  x.drawImage(im, l + (w - a) / 2, t + (h - b) / 2, a, b);
}
export async function allSheet(blobs, studio) {
  const [c, x] = paper(W, H);
  if (studio) x.drawImage(await decode(studio), 0, 0, MAN, H);
  for (const [i, b] of cells(blobs.length, !!studio).entries()) await fit(x, blobs[i], b.x * W + 12, b.y * H + 12, b.w * W - 24, b.h * H - 24);
  return toBlob(c, 'image/jpeg', 0.92);
}
/** Три манекена в ряд, под каждым его вещи. */
export async function looksSheet(sets, studio) {
  const man = await decode(studio), low = 640, [c, x] = paper(MAN * sets.length, H + low);
  for (const [n, blobs] of sets.entries()) {
    x.drawImage(man, n * MAN + 4, 0, MAN - 8, H);
    const cols = blobs.length > 4 ? 3 : blobs.length > 1 ? 2 : 1, rows = Math.ceil(blobs.length / cols), w = (MAN - 40) / cols, h = (low - 20) / rows;
    for (const [i, b] of blobs.entries()) await fit(x, b, n * MAN + 20 + (i % cols) * w + 6, H + 10 + Math.floor(i / cols) * h + 6, w - 12, h - 12);
  }
  return toBlob(c, 'image/jpeg', 0.92);
}
const wide = (img) => Math.abs(img.naturalWidth / img.naturalHeight / (W / H) - 1) < 0.08;
const WRONG = 'Это не та картинка: нужна широкая, со всеми вещами сразу. Выберите ответ Gemini целиком.';
function part(img, l, t, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h)), [c, x] = paper(Math.round(w * k), Math.round(h * k));
  x.drawImage(img, l, t, w, h, 0, 0, c.width, c.height);
  return c;
}
/** Разрезает ответ Gemini. Вещь достаётся той клетке, где её середина, поэтому лёгкий сдвиг не мешает. */
export async function cutAll(file, n, man) {
  const img = await decode(file), iw = img.naturalWidth, ih = img.naturalHeight;
  if (!wide(img)) throw new Error(WRONG);
  const x0 = man ? Math.round((iw * MAN) / W) : 0, pad = man ? Math.round(iw * 0.006) : 0;
  const c = part(img, x0 + pad, 0, iw - x0 - pad, ih, 1800), g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(0, 0, c.width, c.height); // тонкая кромка по краю не должна мешать
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  if (!onWhite(d, c.width, c.height) || !strip(d, c.width, c.height)) throw new Error('Фон за вещами не чисто белый. Напишите в Gemini: «сделай фон за вещами чисто белым» и выберите новую картинку.');
  const own = share(d, c.width, c.height, cells(n, man).map((b) => {
    const k = c.width / (iw - x0 - pad);
    return { x: (b.x * iw - x0 - pad) * k, y: b.y * c.height, w: b.w * iw * k, h: b.h * c.height };
  }));
  const items = [];
  for (let i = 0; i < n; i++) {
    const [o, x] = paper(c.width, c.height), one = new ImageData(new Uint8ClampedArray(d), c.width, c.height);
    let sum = 0;
    for (let p = 0; p < own.length; p++) if (own[p] !== i + 1) one.data[p * 4 + 3] = 0; else sum++;
    if (sum < c.width * c.height * 0.002) throw new Error('Не все вещи попали на картинку. Попросите Gemini сделать заново.');
    x.clearRect(0, 0, o.width, o.height); x.putImageData(one, 0, 0);
    const t = draw(trim(o), 640);
    items.push({ blob: await toBlob(t, 'image/png'), color: mainColor(t, true) });
  }
  return { items, look: man ? await jpeg(part(img, 0, 0, x0 - Math.round(iw * 0.002), ih, 1400), 0.9) : null };
}
/** Чистая функция: номер клетки для каждой точки, 0 для фона. Связный кусок целиком идёт в одну клетку. */
export function share(d, w, h, boxes) {
  const own = new Uint8Array(w * h), seen = new Uint8Array(w * h);
  for (let s = 0; s < own.length; s++) {
    if (seen[s] || d[s * 4 + 3] < 20) continue;
    const st = [s], all = [];
    let sx = 0, sy = 0;
    seen[s] = 1;
    while (st.length) {
      const p = st.pop(), x = p % w;
      all.push(p); sx += x; sy += (p - x) / w;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < own.length && !seen[q] && d[q * 4 + 3] >= 20) { seen[q] = 1; st.push(q); }
    }
    const mx = sx / all.length, my = sy / all.length;
    const at = boxes.findIndex((b) => mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h) + 1;
    for (const p of all) own[p] = at;
  }
  return own;
}
export async function cutLooks(file, n) {
  const img = await decode(file), iw = img.naturalWidth, ih = img.naturalHeight, w = iw / n;
  if (!wide(img)) throw new Error(WRONG);
  const out = [], tall = Math.min(w * 0.985, (ih * 745) / 1324);
  for (let i = 0; i < n; i++) out.push(await jpeg(part(img, i * w + (w - tall) / 2, 0, tall, ih, 1400), 0.9));
  return out;
}
/** Несколько мелких вещей на одном белом листе 512 на 512. */
export async function plate(blobs) {
  const [c, x] = paper(512, 512), cols = Math.ceil(Math.sqrt(blobs.length)), rows = Math.ceil(blobs.length / cols), w = 512 / cols, h = 512 / rows;
  for (const [i, b] of blobs.entries()) await fit(x, b, (i % cols) * w + 8, Math.floor(i / cols) * h + 8, w - 16, h - 16);
  return toBlob(c, 'image/jpeg', 0.94);
}
/** На фото манекен, а не человек: лицо гладкое и белое. */
export function isDoll(c) {
  const w = Math.round(c.width * 0.06), h = Math.round(c.height * 0.035);
  const { data: d } = c.getContext('2d').getImageData(Math.round(c.width * 0.47), Math.round(c.height * 0.095), w, h);
  let ok = 0;
  for (let p = 0; p < d.length; p += 4) { const a = Math.min(d[p], d[p + 1], d[p + 2]); if (a > 150 && Math.max(d[p], d[p + 1], d[p + 2]) - a < 28) ok++; }
  return ok > w * h * 0.85;
}
/** Заправленной вещи прячем нижний край: иначе модель рисует его поверх брюк. */
export async function hideHem(blob) {
  const c = draw(await decode(blob), 900);
  c.getContext('2d').clearRect(c.width * 0.2, c.height * 0.8, c.width * 0.6, c.height * 0.2);
  return toBlob(c, 'image/png');
}
/** Верх навыпуск: кладём его поверх низа так, чтобы пояс был закрыт. Модель повторяет то, что видит. */
export async function layered(top, low) {
  const a = await decode(top), b = await decode(low), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 1040;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1040, 1040);
  const k = Math.min(408 / a.width, 470 / a.height), h = a.height * k, m = Math.min(258 / b.width, 640 / b.height), y = 20 + h - b.height * m * 0.17;
  g.drawImage(b, 520 - (b.width * m) / 2, y, b.width * m, b.height * m);
  g.drawImage(a, 520 - (a.width * k) / 2, 20, a.width * k, h);
  return jpeg(draw(c, 512), 0.92);
}

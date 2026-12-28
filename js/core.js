// Логика без экрана и без сети: типы вещей, цвета, подбор образов, поездки, покупки.
export const VERSION = 32; // та же цифра, что в sw.js
export const TYPES = {
  tee: ['Футболка', 'top', 0], shirt: ['Рубашка', 'top', 1], sweater: ['Свитер', 'mid', 2], hoodie: ['Худи', 'mid', 2],
  jacket: ['Куртка', 'outer', 2], coat: ['Пальто или парка', 'outer', 3], pants: ['Брюки', 'bottom', 1], jeans: ['Джинсы', 'bottom', 1],
  shorts: ['Шорты', 'bottom', 0], sneakers: ['Кроссовки', 'shoes', 1], boots: ['Ботинки', 'shoes', 2], sandals: ['Открытая обувь', 'shoes', 0],
  hat: ['Шапка', 'hat', 1], scarf: ['Шарф', 'scarf', 1], bag: ['Сумка', 'bag', 0], other: ['Другое', 'other', 0],
};
export const GROUPS = { top: 'Верх', bottom: 'Низ', outer: 'Верхняя одежда', shoes: 'Обувь', acc: 'Аксессуары' };
export const COLORS = {
  black: ['Чёрный', '#1f2023'], white: ['Белый', '#f3f3f0'], gray: ['Серый', '#8c9196'], beige: ['Бежевый', '#d6c7a9'], brown: ['Коричневый', '#74492e'],
  navy: ['Тёмно-синий', '#24344f'], blue: ['Синий', '#2f5fb3'], sky: ['Голубой', '#a3c4e2'], green: ['Зелёный', '#2f7d4f'], khaki: ['Хаки', '#5b6348'],
  red: ['Красный', '#c5302e'], wine: ['Бордовый', '#6f2233'], orange: ['Оранжевый', '#d5762b'], yellow: ['Жёлтый', '#e6c13f'], pink: ['Розовый', '#e3a3b1'], purple: ['Фиолетовый', '#6d4a94'],
};
const HUE = { green: 145, red: 5, wine: 345, orange: 28, yellow: 48, pink: 345, purple: 270, blue: 218, sky: 208 };
export const slot = (it) => (it.same ? null : TYPES[it.type]?.[1] ?? null); // same: второе фото вещи, которая уже есть
export const group = (it) => ({ top: 'top', mid: 'top', bottom: 'bottom', outer: 'outer', shoes: 'shoes' })[slot(it)] ?? 'acc';

const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };

/* ---- цвет ---- */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function lab([r, g, b]) {
  const f = (v) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const [R, G, B] = [f(r), f(g), f(b)];
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = h((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = h(0.2126 * R + 0.7152 * G + 0.0722 * B), z = h((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function nearestColor(c) {
  const a = lab(c);
  let best = 'gray', bd = Infinity;
  for (const [k, [, hex]] of Object.entries(COLORS)) {
    const b = lab(rgb(hex));
    const d = 0.6 * (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
/** Насколько два цвета дружат: от -1 до 1. */
export function harmony(a, b) {
  const x = HUE[a], y = HUE[b];
  if (a === b) return x == null ? (a === 'black' || a === 'navy' ? 0.5 : 0.2) : -0.1;
  if (x == null && y == null) return 0.8;
  if (x == null || y == null) return 0.7;
  const d = Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
  if (d <= 25) return 0.4;
  if (a === 'sky' || b === 'sky') return 0.2;
  return d >= 150 && d <= 190 ? 0 : -0.8;
}

/* ---- носка ---- */
export function stats(state, id, today) {
  const days = state.wears.filter((w) => w.ids.includes(id)).map((w) => w.date).sort();
  const last = days.at(-1) ?? null;
  const it = state.items.find((i) => i.id === id);
  return { count: days.length, last, days, since: last ? diffDays(last, today) : null, perWear: it?.price && days.length ? it.price / days.length : null };
}
/** Сколько дней вещь лежит без дела: от последней носки или от добавления. */
export const idle = (state, it, today) => Math.max(0, diffDays(stats(state, it.id, today).last ?? it.added, today));

/* ---- подбор образа ---- */
export const ORDER = ['outer', 'mid', 'top', 'bottom', 'shoes', 'hat', 'scarf', 'bag', 'other'];
export const sortLook = (items) => [...items].sort((a, b) => ORDER.indexOf(slot(a)) - ORDER.indexOf(slot(b)));
export const key = (ids) => [...ids].sort().join('+');
export const needWarm = (feel) => Math.max(0, Math.min(7, (24 - feel) / 3.2));

/** Все хорошие образы, лучший первым. w: { feel, rain }. opts.bag: вещи, которые уже едут в поездку. */
export function rank(state, w, today, opts = {}) {
  const { bag = null, skipWash = true, avoid = null } = opts;
  const need = needWarm(w.feel);
  const last = new Map();
  for (const x of state.wears) if (x.date < today) for (const id of x.ids) if (!last.has(id) || last.get(id) < x.date) last.set(id, x.date);
  const solo = (it) => {
    const s = slot(it);
    const d = diffDays(last.get(it.id) ?? it.added, today);
    let v = Math.min(Math.max(d, 0), 30) / 30;
    if (last.has(it.id) && d <= 1 && s !== 'outer' && s !== 'shoes') v -= 1.2;
    if (w.rain && (s === 'outer' || s === 'shoes')) v += it.rain ? 1.3 : -0.4;
    if (it.type === 'shorts') v += w.feel >= 22 ? 0.8 : -5;
    if (it.type === 'sandals') v += w.feel >= 22 && !w.rain ? 0.6 : -5;
    if (it.type === 'boots') v += w.feel < 12 ? 0.4 : w.feel > 20 ? -1.5 : 0;
    if (bag) v += bag.has(it.id) ? 1.6 : 0;
    if (avoid?.has(it.id)) v -= 4;
    return v;
  };
  const by = {};
  for (const it of state.items) {
    const s = slot(it);
    if (!s || (skipWash && it.wash)) continue;
    (by[s] ??= []).push({ it, v: solo(it) });
  }
  const pick = (s, n = 7) => (by[s] ?? []).sort((a, b) => b.v - a.v).slice(0, n);
  const opt = (s) => [null, ...pick(s)];
  const bottoms = pick('bottom'), shoes = pick('shoes');
  const saved = new Set(state.looks.map((l) => key(l.ids)));
  const out = [];
  for (const top of opt('top')) for (const mid of opt('mid')) {
    if (!top && !mid) continue;
    for (const outer of opt('outer')) {
      const warm = [top, mid, outer].reduce((n, x) => n + (x ? x.it.warm : 0), 0);
      const miss = need - warm;
      const base = -(miss > 0 ? miss * 0.9 : -miss * 0.7) - (top ? 0 : 0.25) - (w.rain && !outer && w.feel < 20 ? 1 : 0);
      for (const b of bottoms.length ? bottoms : [null]) for (const sh of shoes.length ? shoes : [null]) {
        const parts = [outer, mid, top, b, sh].filter(Boolean);
        let sum = base, bright = new Set();
        for (let i = 0; i < parts.length; i++) {
          sum += parts[i].v * 0.8;
          if (HUE[parts[i].it.color] != null && parts[i].it.color !== 'sky') bright.add(parts[i].it.color);
          for (let j = i + 1; j < parts.length; j++) sum += harmony(parts[i].it.color, parts[j].it.color) * 0.25;
        }
        // лишняя вещь не должна выигрывать только потому, что она лишняя
        sum -= parts.length * 0.75 + Math.max(0, bright.size - 1) * 0.5;
        const ids = parts.map((p) => p.it.id);
        if (saved.has(key(ids))) sum += 0.6;
        out.push({ ids, score: sum, warm });
      }
    }
  }
  out.sort((a, b) => b.score - a.score);
  const list = out.slice(0, 400);
  const extra = w.feel < 7 ? [pick('hat', 1)[0], pick('scarf', 1)[0]].filter(Boolean).map((x) => x.it.id) : [];
  return list.map((l) => ({ ...l, ids: [...l.ids, ...extra] }));
}
/** Несколько заметно разных образов: каждый следующий меняет хотя бы две вещи, пока это возможно. */
export function variants(ranked, n = 12) {
  const res = [];
  for (const min of [2, 1]) for (const l of ranked) {
    if (res.length >= n) return res;
    if (res.every((r) => l.ids.filter((id) => !r.ids.includes(id)).length + r.ids.filter((id) => !l.ids.includes(id)).length >= min * 2)) res.push(l);
  }
  return res;
}
export function reason(state, ids, w, today) {
  const items = ids.map((id) => state.items.find((i) => i.id === id)).filter(Boolean);
  const name = (i) => i.name.toLowerCase();
  const list = (a) => a.map(name).join(' и ');
  const lines = [];
  const dry = items.filter((i) => i.rain && ['outer', 'shoes'].includes(slot(i)));
  if (w?.rain) lines.push(dry.length ? `Дождь${w.rainAt ? ` после ${w.rainAt}` : ''}, поэтому ${list(dry)}` : `Дождь${w.rainAt ? ` после ${w.rainAt}` : ''}, возьмите зонт`);
  else if (w) lines.push(w.feel >= 24 ? 'Жарко, поэтому всё лёгкое' : w.feel >= 17 ? 'Тепло и без дождя' : w.feel >= 9 ? 'Прохладно, но сухо' : 'Холодно, поэтому слоями');
  const warm = items.filter((i) => ['top', 'mid', 'outer'].includes(slot(i))).reduce((n, i) => n + i.warm, 0);
  if (w && needWarm(w.feel) - warm > 2) lines.push('Может быть холодно: тёплых вещей не хватает');
  else {
    const old = items.map((i) => [i, idle(state, i, today), stats(state, i.id, today).count]).filter((x) => x[2] && x[1] >= 14).sort((a, b) => b[1] - a[1])[0];
    if (old) lines.push(`${old[0].name}: без дела уже ${old[1]} ${plural(old[1], 'день', 'дня', 'дней')}`);
  }
  return lines;
}

/* ---- поездка ---- */
export function planTrip(state, trip, weather) {
  const bag = new Set(), days = [];
  let prev = null;
  for (let i = 0; i < trip.days; i++) {
    const date = addDays(trip.start, i);
    const w = weather?.[date] ?? { feel: trip.feel, rain: false, guess: true };
    // верх нельзя носить два дня подряд, куртку, низ и обувь можно
    const avoid = new Set((prev ?? []).filter((id) => ['top', 'mid'].includes(slot(state.items.find((x) => x.id === id)))));
    const best = rank(state, w, trip.start, { bag, skipWash: false, avoid })[0];
    const ids = best?.ids ?? [];
    ids.forEach((id) => bag.add(id));
    days.push({ date, ids, w });
    prev = ids;
  }
  return { days, bag: [...bag] };
}

/* ---- покупки ---- */
export function judge(state, wish) {
  const s = TYPES[wish.type]?.[1];
  const matches = state.items.filter((i) => slot(i) && slot(i) !== s && !['other'].includes(slot(i)) && harmony(i.color, wish.color) >= 0.4);
  const near = (a, b) => { const x = lab(rgb(COLORS[a][1])), y = lab(rgb(COLORS[b][1])); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 28; };
  const similar = state.items.filter((i) => i.type === wish.type && near(i.color, wish.color));
  return { matches, similar };
}

/* ---- состояние ---- */
export const blank = () => ({ v: 1, items: [], wears: [], looks: [], trips: [], wishes: [], settings: { city: null, cur: '₺', lastBackup: null }, weather: null });
const str = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && iso(toDate(v)) === v;
const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const idOk = (v) => typeof v === 'string' && /^[a-z0-9]{4,24}$/.test(v);
const arr = (v) => (Array.isArray(v) ? v : []);
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) throw new Error('Это не копия гардероба.');
  const s = blank();
  const today = iso(new Date());
  const thing = (i) => ({ id: i.id, name: str(i.name) || 'Вещь', type: Object.hasOwn(TYPES, i.type) ? i.type : null, color: Object.hasOwn(COLORS, i.color) ? i.color : 'gray', price: num(i.price, 0, 1e9, null), added: isDate(i.added) ? i.added : today });
  s.items = arr(raw.items).filter((i) => i && idOk(i.id)).map((i) => ({ ...thing(i), warm: num(i.warm, 0, 3, 1), rain: !!i.rain, wash: !!i.wash, cut: !!i.cut, pretty: !!i.pretty, skip: !!i.skip, same: !!i.same, sure: !!i.sure, back: !!i.back }));
  const known = new Set(s.items.map((i) => i.id));
  const ids = (v) => [...new Set(arr(v).filter((x) => known.has(x)))];
  s.wears = arr(raw.wears).filter((w) => w && isDate(w.date)).map((w) => ({ date: w.date, ids: ids(w.ids) })).filter((w) => w.ids.length);
  s.looks = arr(raw.looks).filter((l) => l && idOk(l.id)).map((l) => ({ id: l.id, ids: ids(l.ids) })).filter((l) => l.ids.length);
  s.trips = arr(raw.trips).filter((t) => t && idOk(t.id) && isDate(t.start)).map((t) => ({
    id: t.id, city: city(t.city), start: t.start, days: num(Math.round(t.days), 1, 14, 3), feel: num(t.feel, -30, 45, 15), packed: ids(t.packed),
    plan: arr(t.plan).filter((d) => d && isDate(d.date)).map((d) => ({ date: d.date, ids: ids(d.ids), w: { feel: num(d.w?.feel, -60, 60, 15), t: num(d.w?.t, -60, 60, null), rain: !!d.w?.rain, guess: !!d.w?.guess } })),
  }));
  s.wishes = arr(raw.wishes).filter((w) => w && idOk(w.id)).map((w) => ({ ...thing(w), until: isDate(w.until) ? w.until : null, cut: !!w.cut, pic: !!w.pic })).filter((w) => w.type);
  s.tuck = arr(raw.tuck).filter((k) => typeof k === 'string' && k.split('+').every((x) => known.has(x)));
  s.hem = arr(raw.hem).filter((k) => typeof k === 'string' && k.split('+').every((x) => known.has(x)));
  const st = raw.settings ?? {};
  s.settings = { city: st.city ? city(st.city) : null, cur: ['₺', '₽', '$'].includes(st.cur) ? st.cur : '₺', lastBackup: isDate(st.lastBackup) ? st.lastBackup : null };
  return s;
}
const city = (c) => ({ name: str(c?.name) || 'Город', lat: num(c?.lat, -90, 90, null), lon: num(c?.lon, -180, 180, null) });

/* ---- погода Open-Meteo: часы 8-21 превращаем в сводку дня ---- */
export function digest(raw, now = null) {
  const h = raw?.hourly, days = {};
  if (!h?.time) return days;
  h.time.forEach((t, i) => {
    const [date, hm] = t.split('T'), hour = +hm.slice(0, 2);
    if (hour < 8 || hour > 21 || h.temperature_2m[i] == null) return;
    if (now && date === now.date && hour < Math.min(now.hour, 20)) return;
    const d = (days[date] ??= { ts: [], fs: [], rainAt: null });
    d.ts.push(h.temperature_2m[i]); d.fs.push(h.apparent_temperature[i] ?? h.temperature_2m[i]);
    if (!d.rainAt && (h.precipitation[i] ?? 0) >= 0.2 && (h.precipitation_probability?.[i] ?? 100) >= 45) d.rainAt = hm;
  });
  for (const [k, d] of Object.entries(days)) {
    days[k] = { t: Math.round(Math.max(...d.ts)), feel: Math.round(d.fs.reduce((a, b) => a + b, 0) / d.fs.length), rain: !!d.rainAt, rainAt: d.rainAt };
  }
  return days;
}

/* ---- запросы для Gemini: одинаковые для любых вещей и любого человека ---- */
export const ASK = {
  all: 'Слева пустой манекен в студии, справа сеткой мои вещи, по одной в клетке. Сделай одну картинку 16:9 с точно такой же раскладкой: те же места и размеры. Слева: тот же манекен, тот же кадр, поза, свет и фон, и все вещи справа на нём по-настоящему надеты, ткань ложится по фигуре с естественными складками и тенями; если есть верхняя одежда и вещь под неё, верхняя расстёгнута и нижняя видна. Справа: в каждой клетке та же вещь, что и была, но как каталожный снимок. Одежда надета на невидимый манекен, вид строго спереди, симметрично, застёгнута, рукава и штанины прямо вниз. Обувь: пара рядом носками к зрителю, камера на уровне подошвы. Остальное: вид спереди, ровно. Каждая вещь выглажена, видна целиком, крупно, вырезана по контуру на сплошном белом фоне #FFFFFF: без пола, тени, рамок, рук и посторонних предметов, вещи не касаются друг друга. Сами вещи не меняй: цвет, фактура ткани, покрой, длина, рисунок и надписи точно как на фото. Рассмотри ворот, края рукавов, низ и швы на каждом фото и повтори их один в один: если край ровный, без резинки и манжеты, он таким и остаётся. Не додумывай детали, которых на фото нет. Никакого текста и линий.',
  items: 'На картинке сеткой мои вещи, по одной в клетке. Сделай одну картинку 16:9 с точно такой же раскладкой: те же места и размеры, в каждой клетке та же вещь, что и была, но как каталожный снимок. Одежда надета на невидимый манекен, вид строго спереди, симметрично, застёгнута, рукава и штанины прямо вниз. Обувь: пара рядом носками к зрителю, камера на уровне подошвы. Остальное: вид спереди, ровно. Каждая вещь выглажена, видна целиком, крупно, вырезана по контуру на сплошном белом фоне #FFFFFF: без пола, тени, рамок, рук и посторонних предметов, вещи не касаются друг друга. Сами вещи не меняй: цвет, фактура ткани, покрой, длина, рисунок и надписи точно как на фото. Рассмотри ворот, края рукавов, низ и швы на каждом фото и повтори их один в один: если край ровный, без резинки и манжеты, он таким и остаётся. Не додумывай детали, которых на фото нет. Никакого текста и линий.',
  looks: 'Вверху три одинаковых пустых манекена в студии, под каждым его набор вещей. Сделай одну горизонтальную картинку 16:9 из трёх равных вертикальных частей, только манекены, без нижнего ряда вещей. В каждой части тот же манекен, тот же кадр в полный рост, поза, свет и фон, и на нём по-настоящему надеты только вещи из набора под ним, ткань ложится по фигуре с естественными складками и тенями; если есть верхняя одежда и вещь под неё, верхняя расстёгнута и нижняя видна, а если под верхней одеждой ничего нет, она застёгнута. Вещи те же самые: цвет, ткань, покрой и длина как в наборе. Ворот, края рукавов и низ повтори один в один: если край ровный, без резинки и манжеты, он таким и остаётся. Ничего не добавляй: чего нет в наборе, того нет и на манекене. Никакого текста и линий.',
  item: 'Сделай из этого фото каталожный снимок той же самой вещи. Если это одежда: она надета на невидимый манекен, вид строго спереди, симметрично, застёгнута, рукава или штанины прямо опущены вниз. Если это обувь: пара рядом носками к зрителю, камера на уровне подошвы. Если это головной убор, сумка или аксессуар: вид спереди, ровно. Вещь чистая и выглаженная, как новая. Убери руки, людей, вешалку и всё лишнее. Вещь вырезана по контуру и помещена на сплошной белый фон #FFFFFF: без пола, без тени, без отражения. Видна целиком, с полями со всех сторон. Саму вещь не меняй: цвет, ткань, длина, рисунок и надписи точно как на фото. Не додумывай детали, которых на фото нет: петли, манжеты, карманы, швы, логотипы.',
  look: 'Слева манекен в студии, справа вещи. Сделай одно реалистичное фото в полный рост: тот же манекен, тот же кадр, поза, свет и фон, что слева, и все вещи справа на нём по-настоящему надеты. Ткань ложится по фигуре, с естественными складками и тенями. Если есть и верхняя одежда, и вещь под неё, верхняя расстёгнута и нижняя видна. Если под верхнюю одежду ничего нет, она застёгнута. Вещи те же самые: цвет, ткань, длина и края рукавов как справа. Ничего не добавляй: чего нет справа, того нет и на манекене. Одна фигура на фото, вертикальный кадр 9:16.',
  fix: 'Сравни результат с моим исходным фото и сделай картинку заново, исправив всё, что отличается. Убери детали, которых на фото нет, и верни пропавшие: цвет, фактуру ткани, длину, края, пояс, карманы, надписи. Ракурс, фон и раскладку оставь прежними.',
};

/** Что отправить в Gemini одним заходом. raw: вещи без картинки. look: манекен оденется в эти вещи. */
export function batch(state, raw, hasLook = false) {
  const first = (s) => raw.find((i) => slot(i) === s);
  const clean = (s) => state.items.find((i) => slot(i) === s && i.pretty && !i.same && !i.wash);
  const set = ORDER.filter((s) => s !== 'other').map((s) => first(s));
  const has = (...s) => set.some((i) => i && s.includes(slot(i)));
  if (!has('top', 'mid')) set.push(clean('top') ?? clean('mid'));
  for (const s of ['bottom', 'shoes']) if (!has(s)) set.push(clean(s));
  const items = sortLook(set.filter(Boolean)).slice(0, 6), n = items.filter((i) => raw.includes(i)).length;
  const whole = items.some((i) => ['top', 'mid'].includes(slot(i))) && items.some((i) => slot(i) === 'bottom');
  if (whole && n && (!hasLook || n >= Math.min(6, raw.length))) return { look: true, items };
  return { look: false, items: sortLook(raw).slice(0, 6) };
}
/** Три сочетания без фото: сначала то, что на экране, потом соседние по стрелкам, потом остальные. */
export function toShoot(state, ids, done, more = [], n = 3) {
  const near = ROWS.flatMap(([s]) => [1, -1].map((d) => step(state, ids, s, d)));
  const deep = near.flatMap((l) => ROWS.flatMap(([s]) => [1, -1].map((d) => step(state, l, s, d))));
  const of = (l) => l.map((id) => state.items.find((i) => i.id === id)).filter(Boolean), seen = new Set(), out = [];
  for (const l of [ids, ...near, ...deep, ...more]) {
    const k = key(l), its = of(l);
    if (seen.has(k) || done.has(`look:${k}`) || !its.every((i) => i.cut) || !its.some((i) => ['outer', 'mid', 'top'].includes(slot(i)))) continue;
    seen.add(k); out.push([...l]);
    if (out.length === n) break;
  }
  return out;
}

/** Убирает вещи и всё, что на них ссылается. */
export function without(state, gone) {
  const g = new Set(gone), no = (v) => v.filter((x) => !g.has(x));
  state.items = state.items.filter((i) => !g.has(i.id));
  state.wears = state.wears.map((w) => ({ ...w, ids: no(w.ids) })).filter((w) => w.ids.length);
  state.looks = state.looks.filter((l) => !l.ids.some((id) => g.has(id)));
  state.tuck = (state.tuck ?? []).filter((k) => !k.split('+').some((id) => g.has(id)));
  state.hem = (state.hem ?? []).filter((k) => !k.split('+').some((id) => g.has(id)));
  for (const t of state.trips) { t.packed = no(t.packed); for (const d of t.plan) d.ids = no(d.ids); }
  return state;
}
/** Нарисованные примеры из пробного просмотра. */
export const isDemo = (id) => /^demo\d{1,2}$/.test(id);

/* ---- манекен: место вещи в процентах от фигуры 300 на 640: слева, сверху, ширина, высота, слой ---- */
/** Набросок с заправленным верхом: пояс брюк выше, край верха под ним скрыт, рукава остаются. */
export function tuckCss(s, y, h) {
  if (s === 'bottom') return ';z-index:5';
  if (s !== 'top' && s !== 'mid') return '';
  const w = Math.round(((41 - y) / h) * 100);
  return w >= 100 ? ';z-index:4' : `;z-index:4;clip-path:polygon(0 0,100% 0,100% 100%,83% 100%,83% ${w}%,17% ${w}%,17% 100%,0 100%)`;
}
export function dress(items) {
  const coat = items.some((i) => slot(i) === 'outer'); // под курткой виден только ворот
  const over = coat || items.some((i) => slot(i) === 'mid');
  return items.map((i) => {
    const s = slot(i);
    const loose = !i.pretty; // снято лёжа, рукава раскинуты: нужно больше места по ширине
    const box = {
      top: over ? [31, 15, 38, 22, 4] : i.type === 'tee' ? [19, 15.2, 62, 31, 4] : loose ? [13, 15, 74, 36, 4] : [16, 15, 68, 37, 4],
      mid: coat ? [30, 14.5, 40, 24, 5] : loose ? [12, 14.4, 76, 37, 5] : [15, 14.4, 70, 38, 5],
      outer: loose ? [7, 13.2, 86, i.type === 'coat' ? 50 : 40, 6] : [14.5, 13, 71, i.type === 'coat' ? 52 : 39.5, 6],
      bottom: i.type === 'shorts' ? [28, 40, 44, 24, 3] : [28.5, 40, 43, 50.5, 3], shoes: [28, 87, 44, 12.6, 2],
      hat: [39, 0, 22, 9.5, 8], scarf: [36, 14, 28, 16, 7], bag: [72, 46, 24, 20, 9], other: [0, 46, 22, 18, 9],
    }[s];
    return [i, box];
  });
}

/* ---- имя вещи: «Серое худи», «Чёрные джинсы» ---- */
const NOUN = { tee: ['футболка', 'f'], shirt: ['рубашка', 'f'], sweater: ['свитер', 'm'], hoodie: ['худи', 'n'], jacket: ['куртка', 'f'], coat: ['парка', 'f'], pants: ['брюки', 'p'], jeans: ['джинсы', 'p'], shorts: ['шорты', 'p'], sneakers: ['кроссовки', 'p'], boots: ['ботинки', 'p'], sandals: ['сандалии', 'p'], hat: ['шапка', 'f'], scarf: ['шарф', 'm'], bag: ['сумка', 'f'], other: ['вещь', 'f'] };
export function autoName(type, color) {
  if (!type) return 'Новая вещь';
  const [noun, g] = NOUN[type], c = COLORS[color][0];
  if (color === 'khaki') return `${noun[0].toUpperCase()}${noun.slice(1)} хаки`;
  const soft = color === 'blue' || color === 'navy';
  const end = g === 'm' ? c.slice(-2) : { f: soft ? 'яя' : 'ая', n: soft ? 'ее' : 'ое', p: soft ? 'ие' : 'ые' }[g];
  return `${c.slice(0, -2)}${end} ${noun}`;
}

/* ---- смена вещи на манекене стрелками ---- */
export const ROWS = [['outer', 'Куртка', 24], ['up', 'Верх', 38], ['bottom', 'Низ', 60], ['shoes', 'Обувь', 88]];
const row = (i) => { const s = i && slot(i); return s === 'top' || s === 'mid' ? 'up' : s; };
/** Что можно надеть на это место. null: можно и ничего не надевать. */
export function choices(state, ids, s) {
  const list = state.items.filter((i) => row(i) === s && (!i.wash || ids.includes(i.id))).map((i) => i.id);
  return list.length && s === 'outer' ? [null, ...list] : list;
}
export function step(state, ids, s, dir) {
  const list = choices(state, ids, s), its = ids.map((id) => state.items.find((i) => i.id === id)).filter((i) => row(i) === s);
  const cur = (its.find((i) => slot(i) === 'mid') ?? its[0])?.id ?? null, at = list.indexOf(cur);
  if (!list.length) return ids;
  return wear(state, ids, at < 0 ? list[0] : list[(at + dir + list.length) % list.length], s);
}
/** Надевает вещь вместо той, что занимает её место. Без id место освобождается. */
export function wear(state, ids, id, s = row(state.items.find((i) => i.id === id))) {
  const rest = s === 'other' ? ids.filter((x) => x !== id) : ids.filter((x) => row(state.items.find((i) => i.id === x)) !== s);
  return id ? [...rest, id] : rest;
}

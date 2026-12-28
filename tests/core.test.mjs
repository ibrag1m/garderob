import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import { strip, onWhite, share } from '../js/image.js';

const T = '2026-12-26';
const it = (id, type, color, o = {}) => ({ id, name: C.TYPES[type][0], type, color, warm: C.TYPES[type][2], rain: false, wash: false, price: null, added: '2026-12-01', ...o });
const base = () => ({ ...C.blank(), items: [
  it('tee1', 'tee', 'white'), it('tee2', 'tee', 'black'), it('shirt', 'shirt', 'sky'), it('sweat', 'sweater', 'beige'), it('hood', 'hoodie', 'gray'),
  it('parka', 'coat', 'khaki', { rain: true }), it('jack', 'jacket', 'navy'), it('jeans', 'jeans', 'navy'), it('chino', 'pants', 'beige'), it('short', 'shorts', 'beige'),
  it('snkr', 'sneakers', 'white'), it('boot', 'boots', 'brown', { rain: true }), it('hat1', 'hat', 'orange')] });

test('холод и дождь: парка и непромокаемые ботинки', () => {
  const best = C.rank(base(), { feel: 5, rain: true }, T)[0];
  assert.ok(best.ids.includes('parka') && best.ids.includes('boot') && best.ids.includes('hat1'));
  assert.ok(!best.ids.includes('short'));
});
test('жара: без курток и свитеров', () => {
  const best = C.rank(base(), { feel: 30, rain: false }, T)[0];
  for (const x of ['parka', 'jack', 'sweat', 'hood', 'boot', 'hat1']) assert.ok(!best.ids.includes(x), x);
});
test('в каждом образе не больше одной вещи на место, есть низ и обувь', () => {
  const s = base();
  for (const l of C.rank(s, { feel: 14, rain: false }, T)) {
    const sl = l.ids.map((id) => C.slot(s.items.find((i) => i.id === id)));
    assert.equal(new Set(sl).size, sl.length);
    assert.ok(sl.includes('bottom') && sl.includes('shoes'));
  }
});
test('стирка исключает, вчерашний верх не повторяется', () => {
  const s = base();
  s.items.find((i) => i.id === 'jeans').wash = true;
  s.wears.push({ date: '2026-12-25', ids: ['sweat', 'tee1'] });
  const best = C.rank(s, { feel: 8, rain: false }, T)[0];
  assert.ok(!best.ids.includes('jeans') && !best.ids.includes('sweat') && !best.ids.includes('tee1'));
});
test('варианты разные', () => {
  const v = C.variants(C.rank(base(), { feel: 12, rain: false }, T), 8);
  assert.equal(v.length, 8);
  assert.equal(new Set(v.map((x) => C.key(x.ids))).size, 8);
});
test('пустой гардероб не ломает подбор', () => assert.deepEqual(C.rank(C.blank(), { feel: 10, rain: false }, T), []));
test('статистика носки и цена выхода', () => {
  const s = base(); s.items[0].price = 900;
  s.wears = [{ date: '2026-12-20', ids: ['tee1'] }, { date: '2026-12-10', ids: ['tee1'] }];
  const x = C.stats(s, 'tee1', T);
  assert.deepEqual([x.count, x.last, x.since, x.perWear], [2, '2026-12-20', 6, 450]);
});
test('поездка: верх не два дня подряд, вещей меньше, чем без повторов', () => {
  const s = base(), p = C.planTrip(s, { start: T, days: 4, feel: 8 }, null);
  assert.equal(p.days.length, 4);
  const mids = p.days.map((d) => d.ids.filter((id) => ['top', 'mid'].includes(C.slot(s.items.find((i) => i.id === id)))));
  for (let i = 1; i < 4; i++) assert.ok(mids[i].every((id) => !mids[i - 1].includes(id)), JSON.stringify(mids));
  assert.ok(p.bag.length < p.days.reduce((n, d) => n + d.ids.length, 0));
});
test('покупка: сочетания и похожие', () => {
  const r = C.judge(base(), { type: 'coat', color: 'khaki' });
  assert.deepEqual(r.similar.map((i) => i.id), ['parka']);
  assert.ok(r.matches.length && r.matches.every((i) => C.slot(i) !== 'outer'));
});
test('цвета определяются', () => {
  assert.equal(C.nearestColor([20, 20, 22]), 'black');
  assert.equal(C.nearestColor([250, 250, 250]), 'white');
  assert.equal(C.nearestColor([47, 71, 102]), 'navy');
  assert.equal(C.nearestColor([122, 28, 45]), 'wine');
});
test('погода: дождь и часы', () => {
  const time = [], n = { temperature_2m: [], apparent_temperature: [], precipitation: [], precipitation_probability: [] };
  for (let h = 0; h < 24; h++) { time.push(`${T}T${String(h).padStart(2, '0')}:00`); n.temperature_2m.push(h); n.apparent_temperature.push(h - 2); n.precipitation.push(h >= 17 ? 1 : 0); n.precipitation_probability.push(h >= 17 ? 80 : 0); }
  assert.deepEqual(C.digest({ hourly: { time, ...n } })[T], { t: 21, feel: 13, rain: true, rainAt: '17:00' });
});
test('копия с чужими данными чистится', () => {
  const s = C.sanitize({ items: [{ id: 'abcd', name: 'x', type: 'constructor', color: '"><img', warm: 99 }, { id: '<b>', type: 'tee' }], wears: [{ date: '2026-02-31', ids: ['abcd'] }, { date: T, ids: ['abcd', 'zzzz'] }] });
  assert.equal(s.items.length, 1);
  assert.deepEqual([s.items[0].type, s.items[0].color, s.items[0].warm], [null, 'gray', 3]);
  assert.deepEqual(s.wears, [{ date: T, ids: ['abcd'] }]);
  assert.throws(() => C.sanitize({}));
});
test('фон стирается, вещь и белый рисунок внутри остаются, соринка пропадает', () => {
  const W = 60, d = new Uint8ClampedArray(W * W * 4).fill(255);
  const px = (x, y, c) => d.set([...c, 255], (y * W + x) * 4);
  for (let y = 15; y < 45; y++) for (let x = 15; x < 45; x++) px(x, y, [30, 60, 40]);
  for (let y = 25; y < 32; y++) for (let x = 25; x < 32; x++) px(x, y, [255, 255, 255]);
  px(55, 55, [120, 120, 120]);
  assert.equal(strip(d, W, W), true);
  const a = (x, y) => d[(y * W + x) * 4 + 3];
  assert.deepEqual([a(2, 2), a(55, 55), a(20, 20), a(28, 28)], [0, 0, 255, 255]);
});
test('пёстрый фон не трогаем', () => {
  const W = 40, d = new Uint8ClampedArray(W * W * 4);
  for (let i = 0; i < W * W; i++) d.set([(i * 97) % 256, (i * 53) % 256, (i * 31) % 256, 255], i * 4);
  assert.equal(strip(d, W, W), false);
});
test('имена согласованы', () => {
  assert.deepEqual([['hoodie', 'gray'], ['jeans', 'navy'], ['tee', 'sky'], ['sweater', 'blue'], ['coat', 'khaki']].map((x) => C.autoName(...x)),
    ['Серое худи', 'Тёмно-синие джинсы', 'Голубая футболка', 'Синий свитер', 'Парка хаки']);
});
test('белая вещь на белом фоне не стирается', () => {
  const W = 60, d = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let y = 15; y < 45; y++) for (let x = 15; x < 45; x++) d.set([236, 236, 234, 255], (y * W + x) * 4);
  assert.equal(strip(d, W, W), true);
  assert.deepEqual([d[(2 * W + 2) * 4 + 3], d[(30 * W + 30) * 4 + 3]], [0, 255]);
});
test('манекен: у каждого типа есть место', () => {
  for (const type of Object.keys(C.TYPES)) assert.equal(C.dress([it('x123', type, 'gray')])[0][1].length, 5, type);
});
test('примеры убираются, свои вещи остаются', () => {
  const s = base();
  s.items.push(it('demo0', 'tee', 'red'), it('demo11', 'jeans', 'navy'));
  s.wears = [{ date: T, ids: ['demo0', 'tee1'] }, { date: '2026-12-20', ids: ['demo11'] }]; s.looks = [{ id: 'look1', ids: ['demo0', 'jeans'] }, { id: 'look2', ids: ['tee1', 'jeans'] }];
  const n = s.items.length; C.without(s, s.items.map((i) => i.id).filter(C.isDemo));
  assert.equal(s.items.length, n - 2);
  assert.deepEqual(s.wears, [{ date: T, ids: ['tee1'] }]);
  assert.deepEqual(s.looks.map((l) => l.id), ['look2']);
  assert.equal(C.isDemo('demo1234'), false);
});
test('стрелки меняют вещь по кругу', () => {
  const s = C.blank(); s.items = [it('a', 'jeans', 'navy'), it('b', 'pants', 'black'), it('t', 'tee', 'white'), it('p', 'coat', 'khaki')];
  assert.deepEqual(C.step(s, ['t', 'a'], 'bottom', 1), ['t', 'b']);
  assert.deepEqual(C.step(s, ['t', 'b'], 'bottom', 1), ['t', 'a']);
  assert.deepEqual(C.step(s, ['t', 'a'], 'outer', 1), ['t', 'a', 'p']);
  assert.deepEqual(C.step(s, ['t', 'a', 'p'], 'outer', 1), ['t', 'a']);
  assert.deepEqual(C.step(s, ['t', 'a'], 'shoes', 1), ['t', 'a']);
});
test('запросы для Gemini общие: без названий конкретных вещей и цветов', () => {
  const words = [...Object.values(C.TYPES).map((t) => t[0]), ...Object.values(C.COLORS).map((c) => c[0])].filter((w) => !['Белый', 'Другое', 'Сумка'].includes(w));
  for (const [k, t] of Object.entries(C.ASK)) for (const w of words) assert.ok(!t.toLowerCase().includes(w.toLowerCase()), `${k}: ${w}`);
});
test('готовая картинка узнаётся по белому фону', () => {
  const W = 20, d = new Uint8ClampedArray(W * W * 4).fill(252);
  for (let p = 0; p < W * W; p++) d[p * 4 + 3] = 255;
  assert.equal(onWhite(d, W, W), true);
  assert.equal(onWhite(new Uint8ClampedArray(W * W * 4).fill(200), W, W), false);
});
test('второе фото той же вещи не попадает в образы', () => {
  const st = { ...C.blank(), items: [{ id: 'shoes001', type: 'sneakers' }, { id: 'shoes002', type: 'boots', same: true }] };
  assert.deepEqual(C.choices(st, ['shoes001'], 'shoes'), ['shoes001']);
  assert.equal(C.sanitize(st).items[1].same, true);
});
test('один заход: первый комплект с манекеном, лишние вещи следующим листом', () => {
  const s = C.blank(), mk = (id, type, pretty = false) => ({ ...it(id, type, 'gray'), pretty, cut: pretty });
  s.items = [mk('shoe', 'sneakers'), mk('pan1', 'pants'), mk('swea', 'sweater'), mk('jack', 'jacket'), mk('pan2', 'jeans')];
  const b = C.batch(s, s.items);
  assert.equal(b.look, true); assert.deepEqual(b.items.map((i) => i.id), ['jack', 'swea', 'pan1', 'shoe']);
  const one = C.blank(); one.items = [mk('pan1', 'pants', true), mk('shoe', 'boots', true), mk('tee1', 'tee')];
  const c = C.batch(one, [one.items[2]], true);
  assert.equal(c.look, true); assert.deepEqual(c.items.map((i) => i.id), ['tee1', 'pan1', 'shoe']);
  const many = C.blank(); many.items = ['aaa1', 'aaa2', 'aaa3'].map((x) => mk(x, 'tee'));
  assert.equal(C.batch(many, many.items).look, false);
});
test('три сочетания без фото: без повторов и без уже снятых', () => {
  const s = C.blank(); s.items = [it('jack', 'jacket', 'gray'), it('swea', 'sweater', 'gray'), it('pant', 'pants', 'gray')].map((i) => ({ ...i, cut: true }));
  const r = C.toShoot(s, ['jack', 'swea', 'pant'], new Set([`look:${C.key(['jack', 'swea', 'pant'])}`]));
  assert.deepEqual(r.map(C.key), [C.key(['swea', 'pant'])]); // куртки на голое тело не предлагаем: верх листается, но не снимается
});
test('шкаф: вещь встаёт на место прежней, верх это один ряд', () => {
  const s = C.blank(); s.items = [it('jack', 'jacket', 'gray'), it('swea', 'sweater', 'gray'), it('shir', 'shirt', 'gray'), it('pant', 'pants', 'gray'), it('jean', 'jeans', 'gray')];
  assert.deepEqual(C.wear(s, ['jack', 'swea', 'pant'], 'shir'), ['jack', 'pant', 'shir']);
  assert.deepEqual(C.wear(s, ['shir', 'pant'], 'jean'), ['shir', 'jean']); assert.deepEqual(C.wear(s, ['shir', 'pant'], 'jack'), ['shir', 'pant', 'jack']);
  assert.deepEqual(C.step(s, ['swea', 'pant'], 'up', 1), ['pant', 'shir']); assert.deepEqual(C.step(s, ['shir', 'pant'], 'up', 1), ['pant', 'swea']);
});
test('разрезание листа: кусок целиком уходит в клетку, где его середина', () => {
  const w = 20, h = 10, d = new Uint8ClampedArray(w * h * 4), on = (x, y) => { d[(y * w + x) * 4 + 3] = 255; };
  for (let x = 2; x < 12; x++) on(x, 5); // заходит за середину листа, но начало слева
  on(17, 2);
  const o = share(d, w, h, [{ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }]);
  assert.equal(o[5 * w + 11], 1); assert.equal(o[2 * w + 17], 2); assert.equal(o[0], 0);
});
test('посредник: запрос собирается только из известных слов', async () => {
  const { promptOf, default: w } = await import('../server/worker.js');
  const p = promptOf('look', [{ type: 'jacket', color: 'black', img: 2 }, { type: 'sweater', img: 3 }, { type: 'pants', img: 4 }]);
  assert.match(p, /the sweater from image 3 untucked, over the trousers from image 4 and the black jacket from image 2 worn open over the top/);
  assert.match(promptOf('look', [{ type: 'coat', img: 2 }]), /zipped closed/);
  for (const t of [[{ type: 'gun', img: 2 }], [{ type: 'constructor', img: 2 }], [{ type: 'tee', color: 'x', img: 2 }], [{ type: 'tee', img: 9 }], [], null]) assert.equal(promptOf('look', t), null);
  assert.equal(promptOf('draw', [{ type: 'tee', img: 2 }]), null);
  const ask = (o, body) => w.fetch(new Request('https://x.dev/', { method: 'POST', headers: { origin: o, 'content-length': '10' }, body }), {});
  assert.equal((await ask('https://evil.example', 'x')).status, 403);
  assert.equal((await ask('https://ibrag1m.github.io', 'x')).status, 400);
});
test('поворот: фото сзади попадает в запрос, чужие слова нет', async () => {
  const { promptOf } = await import('../server/worker.js'), th = [{ type: 'jacket', color: 'black', img: 2 }, { type: 'jeans', img: 1 }];
  const p = promptOf('turn', th, false, 'b');
  assert.match(p, /from directly behind/); assert.match(p, /Image 2 is a photo of the back of the black jacket/); assert.doesNotMatch(p, /Image 1 is a photo/);
  assert.match(promptOf('turn', [{ type: 'jeans', img: 1 }], true, 'l'), /left edge.*tucked/);
  for (const v of ['', 'x', 'constructor', null]) assert.equal(promptOf('turn', th, false, v), null);
  assert.equal(C.sanitize({ items: [{ id: 'aaaaaaaa', type: 'tee', back: 1 }] }).items[0].back, true);
});
test('версия в настройках та же, что в sw.js', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.match(await readFile(new URL('../sw.js', import.meta.url), 'utf8'), new RegExp(`garderob-v${C.VERSION}'`));
});
test('навыпуск или заправить: запрос, сохранение и удаление вещи', async () => {
  const { promptOf } = await import('../server/worker.js'), th = [{ type: 'sweater', img: 2 }, { type: 'jeans', img: 3 }];
  assert.match(promptOf('look', th), /sweater from image 2 untucked, over the jeans from image 3/); assert.match(promptOf('look', th, true), /fully tucked into the high waistband of the jeans/);
  assert.doesNotMatch(promptOf('look', [{ type: 'jeans', img: 2 }], true), /tuck/);
  assert.match(promptOf('look', [{ type: 'shirt', img: 2 }, { type: 'pants', img: 2 }]), /layered exactly as in image 2.*one unbroken hem line/); // верх поверх низа на одной картинке
  assert.match(C.tuckCss('top', 15, 37), /clip-path/); assert.equal(C.tuckCss('shoes', 87, 12), '');
  const s = C.blank(); s.items = [it('swea', 'sweater', 'gray'), it('pant', 'pants', 'gray')]; s.tuck = ['pant+swea', 'чужое', 7];
  const r = C.sanitize(s);
  assert.deepEqual(r.tuck, ['pant+swea']); assert.deepEqual(C.without(r, ['swea']).tuck, []);
});

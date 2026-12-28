// Одна кнопка: фото вещей -> посредник -> готовая картинка. Сервер ничего не хранит.
import { slot } from './core.js';
import { decode, draw, jpeg, prepare, plate, isDoll, hideHem, layered } from './image.js';

const HOME = 'https://garderob.moy-garderob.workers.dev/';
const URL_ = location.hostname === '127.0.0.1' ? 'http://127.0.0.1:8799/' : HOME;
const SEEDS = [26, 21, 25]; // с этих чисел модель ровно выполняет «навыпуск» и «заправить», проверено; дальше случайные
export class Stop extends Error {} // дальше пробовать бесполезно: лимит или нет связи

async function ask(mode, things, pics, { tuck = false, view = '', seed = crypto.getRandomValues(new Uint32Array(1))[0] % 1e9 } = {}) {
  const f = new FormData();
  f.append('mode', mode); if (tuck) f.append('tuck', '1'); if (view) f.append('view', view); f.append('things', JSON.stringify(things));
  f.append('seed', seed);
  for (const p of pics) f.append('pic', p, 'p.jpg');
  let r;
  try { r = await fetch(URL_, { method: 'POST', body: f, signal: AbortSignal.timeout(90000) }); }
  catch { throw new Stop('Нет связи. Проверьте интернет и нажмите ещё раз: готовое уже сохранено.'); }
  if (r.ok) return r.blob();
  const { error } = await r.json().catch(() => ({}));
  if (error === 'limit') throw Object.assign(new Stop('На сегодня бесплатные фото закончились. Ночью они появятся снова.'), { limit: true });
  if (error === 'busy') throw new Stop('Слишком много фото за минуту. Подождите немного и нажмите ещё раз.');
  throw new Error('Не получилось сделать картинку.');
}
/** До трёх попыток: модель изредка ошибается, и это видно по самой картинке. */
async function tries(fn) {
  let last;
  for (let n = 0; n < 3; n++) {
    try { const r = await fn(n); if (r) return r; } catch (e) { if (e instanceof Stop) throw e; last = e; }
  }
  throw last ?? new Error('Не получилось сделать картинку.');
}
const small = async (b) => jpeg(draw(await decode(b), 512), 0.92);
/** Фото вещи -> она же ровно, без фона. */
export async function cleanItem(it, photo) {
  const p = await small(photo);
  return tries(async () => { const r = await prepare(await ask('item', [{ type: it.type, ...(it.sure && { color: it.color }), img: 1 }], [p])); return r.cut && r; });
}
/** Вещи образа -> фото манекена. Больше четырёх картинок модель не берёт, поэтому мелкое кладём на один лист. */
export async function dressDoll(items, blobs, studio, { tuck = false, turn = 0 } = {}) {
  const top = items.find((i) => slot(i) === 'mid') ?? items.find((i) => slot(i) === 'top'), low = items.find((i) => slot(i) === 'bottom'), pair = !tuck && top && low;
  if (tuck) blobs = await Promise.all(blobs.map((b, n) => (['top', 'mid'].includes(slot(items[n])) ? hideHem(b) : b)));
  const of = (i) => blobs[items.indexOf(i)], rest = items.filter((i) => !pair || (i !== top && i !== low)), room = pair ? 2 : 3; // сколько картинок осталось
  const solo = rest.length > room ? room - 1 : rest.length, first = pair ? 3 : 2;
  const pics = [await small(studio), ...(pair ? [await layered(of(top), of(low))] : []), ...(await Promise.all(rest.slice(0, solo).map((i) => small(of(i))))), ...(rest.length > solo ? [await plate(rest.slice(solo).map(of))] : [])];
  const things = items.map((i) => ({ type: i.type, ...(['black', 'white'].includes(i.color) && { color: i.color }), img: rest.includes(i) ? Math.min(rest.indexOf(i), solo) + first : 2 }));
  return tries(async (n) => { const c = draw(await decode(await ask('look', things, pics, { tuck, seed: SEEDS[turn + n] })), 1400); return isDoll(c) && jpeg(c, 0.9); });
}
/** Готовое фото образа -> тот же манекен с другой стороны. backs: фото вещей сзади [{ item, blob }], нужны только для спины. */
export async function turnDoll(view, items, front, backs = [], tuck = false) {
  const pics = [await small(front), ...(await Promise.all(backs.map((b) => small(b.blob))))], at = (i) => backs.findIndex((b) => b.item === i);
  const things = items.map((i) => ({ type: i.type, ...(['black', 'white'].includes(i.color) && { color: i.color }), img: at(i) + 2 }));
  return tries(async (n) => { const c = draw(await decode(await ask('turn', things, pics, { tuck, view, seed: SEEDS[n] })), 1400); return isDoll(c) && jpeg(c, 0.86); });
}
/** Сверху вниз: первыми идут куртка и свитер, им нужны отдельные картинки. */
export const inOrder = (items) => { const o = ['outer', 'mid', 'top', 'bottom', 'shoes', 'hat', 'scarf', 'bag', 'other']; return [...items].sort((a, b) => o.indexOf(slot(a)) - o.indexOf(slot(b))); };

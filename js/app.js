import * as C from './core.js';
import * as store from './store.js';
import { prepare, eraseAt, trim, toBlob, draw, decode, jpeg, sheetOf, allSheet, cutAll, looksSheet, cutLooks } from './image.js';
import * as Rack from './rack.js';
import { cleanItem, dressDoll, turnDoll, inOrder, Stop } from './api.js';

const $ = (s, r = document) => r.querySelector(s);
const page = $('#page'), dlg = $('#dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
const today = () => C.iso(new Date());
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const money = (n) => `${nf.format(n)} ${state.settings.cur}`;
const days = (n) => `${n} ${C.plural(n, 'день', 'дня', 'дней')}`;
const human = (s, o = { day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('ru-RU', o).format(C.toDate(s));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const deg = (n) => `${n > 0 ? '+' : ''}${n}°`;

let state, tab = 'today', onMe = false, asPhoto = true, look = null, lookNo = 0, filter = 'all', part = 'things', trip = null, sheet = null;
const byId = (id) => state.items.find((i) => i.id === id);
const things = (ids) => C.sortLook(ids.map(byId).filter(Boolean));

const sides = new Set(); // стороны образов: ключ side:<l|b|r>:<образ>
const sideKey = (k, v) => (v ? `side:${v}:${k.slice(5)}` : k);
const shots = new Set(); // для каких образов уже есть реалистичное фото

/* ---- картинки ---- */
const urls = new Map();
async function urlOf(k) {
  if (!urls.has(k)) urls.set(k, store.pic(k).then((b) => (b ? URL.createObjectURL(b) : '')));
  return urls.get(k);
}
function forget(keys) { for (const k of keys) { urls.get(k)?.then((u) => u && setTimeout(() => URL.revokeObjectURL(u), 3000)); urls.delete(k); } }
const img = (it, extra = '') => `<img data-pic="${it.id}" alt="${esc(it.name)}" class="${it.cut ? '' : 'raw'}" ${extra}>`;
function hydrate(root) { for (const el of root.querySelectorAll('img[data-pic]')) urlOf(el.dataset.pic).then((u) => { if (u) el.src = u; }); }

/* ---- сохранение ---- */
async function commit(pics = null) {
  for (const p of Object.keys(pics ?? {})) { // фото образа сменилось или удалено: его стороны больше не подходят. Новое фото вещи сзади: переснимем спины
    const id = p.endsWith(':b') && p.slice(0, -2), old = p.startsWith('look:') ? ['l', 'b', 'r'].map((v) => sideKey(p, v)) : id ? [...sides].filter((s) => s.startsWith('side:b:') && s.slice(7).split('+').includes(id)) : [];
    for (const s of old) if (sides.delete(s)) pics[s] = null;
  }
  try {
    pics ? await store.saveWith(state, pics) : await store.save(state);
    if (pics) forget(Object.keys(pics));
  } catch (e) {
    toast(e?.name === 'QuotaExceededError' ? 'На телефоне не хватает места.' : 'Не получилось сохранить. Попробуйте ещё раз.');
    throw e;
  }
}
let tt;
function toast(text, ms = 3200) { const t = $('#toast'); t.textContent = text; try { t.hidePopover(); } catch {} t.showPopover(); clearTimeout(tt); tt = setTimeout(() => t.hidePopover(), ms); }

/* ---- погода ---- */
async function getJSON(url) { const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(r.status); return r.json(); }
const forecast = async (c) => C.digest(await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&hourly=temperature_2m,apparent_temperature,precipitation,precipitation_probability&timezone=auto&forecast_days=16`), { date: today(), hour: new Date().getHours() });
let loading = false;
async function refreshWeather(force) {
  const c = state.settings.city;
  if (!c || c.lat == null || loading || (!force && state.weather && Date.now() - state.weather.at < 72e5 && state.weather.days[today()])) return;
  loading = true;
  try { const d = await forecast(c); if (state.settings.city === c) { state.weather = { at: Date.now(), days: d }; await commit(); if (!worn()) look = null; if (tab === 'today') render(); } } catch { if (force) toast('Погода не загрузилась. Проверьте интернет.'); }
  loading = false;
}
const weather = () => state.weather?.days?.[today()] ?? null;
const season = () => [5, 6, 11, 16, 21, 26, 29, 29, 24, 18, 12, 7][new Date().getMonth()];
const conditions = () => weather() ?? { feel: season(), rain: false };

/* ---- сегодня ---- */
const worn = () => state.wears.find((w) => w.date === today());
function currentLook() {
  if (worn()) return worn().ids;
  if (!look || look.day !== today()) {
    const v = C.variants(C.rank(state, conditions(), today()));
    look = { day: today(), all: v, ids: v[0]?.ids ?? [] }; lookNo = 0;
  }
  look.ids = look.ids.filter(byId);
  return look.ids;
}
function place(items) {
  const has = (s) => items.some((i) => C.slot(i) === s), P = {};
  const o = has('outer'), m = has('mid'), t = has('top');
  if (o) P.outer = [0, 0, 54, 58, -5];
  P.mid = o ? [47, 0, 52, 43, 6] : [0, 2, 57, 50, -4];
  P.top = m ? [2, o ? 55 : 51, 38, 30, -6] : P.mid;
  P.bottom = [58, o || m ? 37 : 14, 40, o || m ? 62 : 80, 3];
  P.shoes = m && t ? [26, 78, 34, 22, -4] : [6, 66, 44, 30, -5];
  P.hat = [40, 55, 19, 17, 10]; P.scarf = [0, 82, 24, 18, 0]; P.bag = [38, 48, 21, 26, 6]; P.other = [40, 40, 18, 16, 0];
  return items.map((i) => [i, P[C.slot(i)]]);
}
const stage = (ids) => `<div class="stage">${place(things(ids)).map(([i, [x, y, w, h, r]], n) => `<button data-act="swap" data-id="${i.id}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;--r:${i.cut ? r : 0}deg" aria-label="${esc(i.name)}, заменить">${img(i, `style="animation-delay:${n * 45}ms"`)}</button>`).join('')}</div>`;

function viewToday() {
  const w = weather(), c = state.settings.city, ids = currentLook(), done = worn();
  document.body.dataset.tone = 'plain';
  const temp = c ? `<button class="temp" data-act="settings" aria-label="Погода, ${esc(c.name)}">${w ? deg(w.t) : '…'}</button>` : `<button class="pill" data-act="city" aria-label="Указать город для погоды">Город</button>`;
  const ready = state.items.some((i) => ['top', 'mid'].includes(C.slot(i))) && state.items.some((i) => C.slot(i) === 'bottom');
  if (!ids.length && !ready) {
    const n = state.items.length, left = todoItems().length;
    const [t, d, act, btn] = left ? ['Осталось отметить, что на фото', `Загружено ${left} фото. На каждое одно нажатие: футболка, джинсы, ботинки.`, 'sort', 'Начать']
      : n ? ['Для образа не хватает вещей', `Добавьте ещё ${missing().join(' и ')}.`, 'add', 'Добавить фото']
      : ['Сфотографируйте свои вещи', 'Одна вещь на фото, целиком, при дневном свете. Можно выбрать сразу несколько. Обувь снимайте парой. Для начала хватит пары футболок, джинсов и обуви.', 'add', 'Добавить фото'];
    return `<div class="row between"><h1>Гардероб</h1>${temp}</div><div class="stack" style="margin-top:14vh"><h2>${t}</h2><p>${d}</p><button class="btn" style="width:100%" data-act="${act}">${btn}</button><p style="font-size:15px">Гардероб хранится только на этом телефоне.</p></div>`;
  }
  const pills = '<button class="pill" data-act="mode" data-v="1">На манекене</button>';
  if (!ids.length) return `<div class="row between">${pills}${temp}</div><div class="stack" style="margin-top:14vh"><h2>Подходящего образа нет</h2><p>Возможно, вещи в стирке. Верните их в гардероб или добавьте новые.</p><button class="btn" data-act="tab" data-v="closet">Открыть гардероб</button></div>`;
  if (onMe) return show(ids, temp);
  const why = done ? ['Сегодня надето', 'Носка записана'] : C.reason(state, ids, w, today());
  const liked = state.looks.some((l) => C.key(l.ids) === C.key(ids));
  return `<div class="row between">${pills}${temp}</div>${todoBanner()}${stage(ids)}
<h2>${esc(why[0] ?? 'Образ из ваших вещей')}</h2>${!done && !onMe && !state.wears.length ? '<p style="margin-top:5px">Коснитесь вещи, чтобы заменить её. Нравится образ? Нажмите «Надеваю».</p>' : ''}${why[1] ? `<p style="margin-top:5px">${esc(why[1])}</p>` : ''}
<div class="row" style="margin-top:16px">${done ? `<button class="btn grow" data-act="unwear">Отменить и выбрать другое</button>` : `<button class="btn grow" data-act="wear">Надеваю</button><button class="pill big" data-act="next">Другой образ</button>`}</div>
<div class="row between" style="margin-top:4px"><button class="link" data-act="like">${liked ? 'Убрать из сохранённых' : 'Сохранить образ'}</button>${done ? '' : '<button class="link" data-act="addTo">Добавить вещь</button>'}</div>`;
}
const body = '<i class="floor"></i><img class="man" src="./img/maneken.webp" alt="">';
const tucked = (ids) => !!state.tuck?.includes(C.key(ids)); // верх заправлен: у такого образа своё фото
const lookKey = (ids, t = tucked(ids)) => `look:${C.key(ids)}${t ? '+tuck' : ''}`;
const canTuck = (ids) => { const s = things(ids).map(C.slot); return (s.includes('top') || s.includes('mid')) && s.includes('bottom'); };
const tuckPills = (ids) => (canTuck(ids) ? `<div class="row tuck" role="group" aria-label="Как носить верх">${[[0, 'Навыпуск'], [1, 'Заправить']].map(([v, l]) => `<button class="pill" aria-pressed="${tucked(ids) === !!v}" data-act="tuck" data-v="${v}">${l}</button>`).join('')}</div>` : '');
const allCut = (ids) => ids.length > 0 && things(ids).every((i) => i.cut) && !missing().length;
const LIMIT = 'Новые фото появятся ночью';
let note = '', dressing = null, dressT = 0, stopDay = localStorage.stopDay ?? ''; // stopDay: в этот день (UTC) бесплатные фото кончились
const utc = () => new Date().toISOString().slice(0, 10);
const chev = (d) => `<svg viewBox="0 0 18 18" aria-hidden="true"><path d="${d < 0 ? 'M11.5 3l-6 6 6 6' : 'M6.500 3l6 6-6 6'}"/></svg>`;
/** Витрина: манекен во весь экран. Есть фото образа: показываем его, нет: вещи поверх манекена, пока фото делается. */
function show(ids, temp) {
  document.body.dataset.tone = 'show';
  const k = lookKey(ids), shot = shots.has(k) && asPhoto, all = things(ids), its = all.filter((i) => i.cut), tuck = canTuck(ids) && tucked(ids), done = worn(), wait = dressing === k;
  const arrows = done ? '' : C.ROWS.filter(([s]) => C.choices(state, ids, s).length > 1).map(([s, name, y]) => [-1, 1].map((d) => `<button class="arr" data-act="step" data-s="${s}" data-d="${d}" style="top:${y}%;${d < 0 ? 'left' : 'right'}:16px" aria-label="${name}: ${d < 0 ? 'предыдущая' : 'следующая'}">${chev(d)}</button>`).join('')).join('');
  const zones = done ? '' : [['up', 'Верх', 13, 33], ['bottom', 'Низ', 46, 40], ['shoes', 'Обувь', 87, 11]].map(([s, name, y, h]) => `<button class="zone" data-act="toRack" data-s="${s}" style="top:${y}%;height:${h}%" aria-label="${name}: выбрать в шкафу"></button>`).join('');
  if (shot && shots.size < 40) for (const s of shots) urlOf(s); // соседние фото наготове, чтобы стрелки меняли без паузы
  const doll = shot ? `<img class="shot" decoding="sync" draggable="false" data-pic="${esc(sideKey(k, faceOf(k)))}" alt="Образ на манекене: ${esc(all.map((i) => i.name).join(', '))}">`
    : `<div class="fig">${body}${C.dress(its).map(([i, [x, y, w, h, z]]) => `<span data-slot="${C.slot(i)}" data-type="${i.type}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%;z-index:${z}${tuck ? C.tuckCss(C.slot(i), y, h) : ''}">${img(i)}</span>`).join('')}</div>`;
  const text = spinning === k ? 'Снимаю со всех сторон…' : wait ? 'Примеряю…' : note || (shot && !localStorage.turned ? 'Проведите пальцем, чтобы повернуть' : done ? 'Сегодня надето' : !shot && asPhoto && allCut(ids) && stopDay === utc() ? LIMIT : '');
  return `<section class="show"><div class="top">${temp}<button class="more" data-act="menu" aria-label="Ещё">•••</button></div>
<div class="stage doll${wait ? ' wait' : ''}">${doll}${zones}${arrows}</div>
<div class="ctl"><p class="st" role="status">${esc(text)}</p>${todoBanner() || (done ? '' : tuckPills(ids))}${done ? '<button class="pill big" data-act="unwear">Отменить и выбрать другое</button>' : '<button class="btn" data-act="wear">Надеваю</button>'}</div></section>`;
}
/* Поворот: ведём пальцем по манекену, меняются готовые фото с четырёх сторон. Снимаются один раз, при первом повороте образа. */
const VIEWS = ['', 'l', 'b', 'r'], KEEP = 40; // стороны храним для сорока последних образов, чтобы не занимать память
let face = 0, faceKey = '', spinning = null, grab = null, spun = false;
const faceOf = (k) => { if (faceKey !== k) { faceKey = k; face = 0; } return sides.has(sideKey(k, VIEWS[face])) ? VIEWS[face] : ''; };
const missingSides = (k) => VIEWS.slice(1).filter((v) => !sides.has(sideKey(k, v)));
async function turnTo(k, n, dir) {
  n = ((n % 4) + 4) % 4;
  for (let i = 0; i < 3 && n && !sides.has(sideKey(k, VIEWS[n])); i++) n = (n + dir + 4) % 4; // этой стороны нет, берём следующую
  if (n === face) return;
  face = n;
  const key = sideKey(k, VIEWS[n]), u = await urlOf(key), el = $('.show .shot');
  if (!el || !u || faceKey !== k || face !== n) return;
  el.dataset.pic = key; el.src = u;
  if (!calm()) el.animate([{ transform: `perspective(900px) rotateY(${dir * 24}deg)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
}
/** Снимает недостающие стороны, все сразу. Что готово, сохраняется. */
async function shootSides(ids, dir) {
  const k = lookKey(ids), todo = missingSides(k);
  if (spinning || !todo.length) return;
  if (stopDay === utc()) { note = LIMIT; return render(); }
  spinning = k; note = ''; const st = $('.st'); if (st) st.textContent = 'Снимаю со всех сторон…'; // без перерисовки: палец ещё на манекене
  const its = inOrder(things(ids)), seen = [its.find((i) => C.slot(i) === 'outer') ?? its.find((i) => C.slot(i) === 'mid') ?? its.find((i) => C.slot(i) === 'top'), ...['bottom', 'shoes'].map((s) => its.find((i) => C.slot(i) === s))].filter((i) => i?.back);
  let err = null;
  try {
    const front = await store.pic(k), backs = (await Promise.all(seen.map(async (item) => ({ item, blob: await store.pic(`${item.id}:b`) })))).filter((b) => b.blob);
    await Promise.all(todo.map(async (v) => {
      try {
        const b = await turnDoll(v, its, front, v === 'b' ? backs : [], k.endsWith('+tuck'));
        if (!shots.has(k)) return; // образ за это время удалили
        await commit({ [sideKey(k, v)]: b }); sides.add(sideKey(k, v)); await urlOf(sideKey(k, v));
      } catch (e) { err = e; }
    }));
  } catch (e) { err = e; }
  spinning = null;
  if (err?.limit) localStorage.stopDay = stopDay = utc();
  if (missingSides(k).length < 3) { localStorage.turned = '1'; await keepSides(k); }
  if (tab !== 'today' || !onMe || dlg.open || lookKey(currentLook()) !== k) return;
  note = err ? (err.limit ? LIMIT : missingSides(k).length < 3 ? 'Снялось не всё, поверните ещё раз' : 'Повернуть не получилось, попробуйте ещё раз') : '';
  grab = null; render();
  if (missingSides(k).length < 3) turnTo(k, face + dir, dir);
}
async function keepSides(k) {
  let l = []; try { l = JSON.parse(localStorage.spun ?? '[]'); } catch {}
  l = [k, ...l.filter((x) => x !== k)].slice(0, KEEP); localStorage.spun = JSON.stringify(l);
  const live = new Set(l.map((x) => x.slice(5))), old = [...sides].filter((s) => !live.has(s.slice(7)));
  if (!old.length) return;
  for (const s of old) sides.delete(s);
  await commit(Object.fromEntries(old.map((s) => [s, null])));
}
page.addEventListener('pointerdown', (e) => { spun = false; grab = e.isPrimary && e.target.closest('.show .stage') && !e.target.closest('.arr') && $('.show .shot') ? { x: e.clientX, y: e.clientY, face, on: false } : null; });
addEventListener('pointermove', (e) => {
  if (!grab || !e.isPrimary) return;
  const dx = e.clientX - grab.x;
  if (!grab.on && (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(e.clientY - grab.y))) return;
  const ids = currentLook(), k = lookKey(ids), dir = dx < 0 ? 1 : -1;
  if (!grab.on) { grab.on = spun = true; note = ''; if (missingSides(k).length) { clearTimeout(dressT); shootSides([...ids], dir); } }
  const el = $('.show .shot');
  if (missingSides(k).length === 3) { if (el && !calm()) el.style.transform = `perspective(900px) rotateY(${Math.max(-16, Math.min(16, dx / 7))}deg)`; return; } // сторон ещё нет: манекен чуть поддаётся пальцу
  const n = grab.face + Math.round(-dx / 75);
  if (n !== grab.n) { const d = n > (grab.n ?? grab.face) ? 1 : -1; grab.n = n; turnTo(k, n, d); }
});
const letGo = () => { if (!grab) return; grab = null; const el = $('.show .shot'); if (el) el.style.transform = ''; };
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo);
page.addEventListener('click', (e) => { if (spun && e.target.closest('.show .stage')) { spun = false; e.stopPropagation(); } }, true); // это был поворот, а не касание вещи

/** Фото образа делается само, когда человек перестал листать. */
function dressSoon(ms = 1500) {
  clearTimeout(dressT);
  if (tab !== 'today' || !onMe || !asPhoto || dlg.open || stopDay === utc()) return;
  const ids = [...currentLook()];
  if (allCut(ids) && !shots.has(lookKey(ids)) && failedLook !== lookKey(ids)) dressT = setTimeout(() => dress(ids), ms);
}
async function dress(ids) {
  if (busy || dressing) return;
  const k = lookKey(ids); dressing = k; note = '';
  render();
  try { await shootLook(ids, await studio()); }
  catch (e) {
    if (e.limit) localStorage.stopDay = stopDay = utc();
    note = e.limit ? LIMIT : e instanceof Stop ? 'Нет связи, фото не сделано' : 'Фото не получилось';
    failedLook = k;
  }
  dressing = null;
  if (tab !== 'today' || dlg.open) return;
  render();
  if (lookKey(currentLook()) === k) { if (shots.has(k)) light(); } else dressSoon(300);
}
let failedLook = null; // не повторяем сами то, что только что не вышло
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Свет на витрине загорается уже на новом образе. */
function light(ms = 650) { const d = $('.show .stage'); if (d && !calm()) d.animate([{ filter: 'brightness(.12)' }, { filter: 'brightness(1.22)', offset: .55 }, { filter: 'brightness(1)' }], { duration: ms, easing: 'ease-out' }); }
/** Вещь снимается с вешалки и летит на манекен. */
async function fly(id, from, src) {
  const s = C.slot(byId(id)), doll = $('.show .shot, .show .fig');
  if (!from || !doll || calm() || !src) return light();
  const r = doll.getBoundingClientRect(), [cy, hh] = s === 'bottom' ? [.68, .44] : s === 'shoes' ? [.94, .1] : ['outer', 'top', 'mid'].includes(s) ? [.36, .37] : [.4, .16];
  const el = new Image(); el.src = src; el.className = 'fly'; el.alt = '';
  Object.assign(el.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.append(el);
  const dx = r.left + r.width / 2 - (from.left + from.width / 2), dy = r.top + r.height * cy - (from.top + from.height / 2), k = (r.height * hh) / from.height;
  const dark = $('.show .stage').animate([{ filter: 'brightness(.12)' }, { filter: 'brightness(.2)' }], { duration: 640, fill: 'forwards' });
  await el.animate([{ transform: 'none' }, { transform: 'translateY(10px) scale(1.12)', offset: .32, easing: 'ease-in-out' }, { transform: `translate(${dx}px,${dy}px) scale(${k}) rotate(-2deg)` }], { duration: 640, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
  dark.cancel(); light();
  await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.catch(() => {});
  el.remove();
}
function menuSheet() {
  const ids = currentLook(), k = lookKey(ids), w = weather(), why = worn() ? null : C.reason(state, ids, w, today()), liked = state.looks.some((l) => C.key(l.ids) === C.key(ids));
  const L = [!worn() && ['next', 'Другой образ'], ['like', liked ? 'Убрать из сохранённых' : 'Сохранить образ'], !worn() && ['addTo', 'Добавить вещь'],
    shots.has(k) && asPhoto && ['spin', 'Повернуть манекен'], allCut(ids) && ['dressNow', shots.has(k) ? 'Переделать фото' : 'Сделать фото сейчас'], shots.has(k) && ['asPhoto', asPhoto ? 'Показать вещи отдельно' : 'Показать фото'], ['flat', 'Разложить вещи'], ['settings', 'Настройки']].filter(Boolean);
  open('menu', 'Образ', `${why?.length ? `<p style="margin-top:0">${esc(why.join('. '))}</p>` : ''}<div class="list">${L.map(([a, l]) => `<button data-act="m" data-v="${a}">${l}</button>`).join('')}</div>`);
}

/* ---- одна кнопка: приложение само делает вещи ровными и одевает манекен ---- */
let busy = null; // { done, all, text }
function showBusy() {
  if (sheet?.kind === 'busy') { $('#bt').textContent = busy.text; $('#bp').value = busy.done; $('#bp').max = busy.all; return; }
  open('busy', 'Одеваю манекен', `<p id="bt" role="status" style="margin-top:0">${esc(busy.text)}</p><progress id="bp" max="${busy.all}" value="${busy.done}" aria-label="Готово"></progress><p>Обычно меньше минуты. Не сворачивайте приложение.</p>`);
}
const tick = (text, add = 0) => { if (!busy) return; busy.done += add; busy.text = text; if (sheet?.kind === 'busy') showBusy(); };
const turns = new Map(); // сколько раз образ уже делали: «Переделать» даёт другой снимок
async function shootLook(ids, room) {
  const its = inOrder(things(ids)), k = lookKey(ids), n = turns.get(k) ?? +shots.has(k);
  turns.set(k, n + 1);
  const blob = await dressDoll(its, await Promise.all(its.map((i) => store.pic(i.id))), room, { tuck: k.endsWith('+tuck'), turn: n });
  if (!ids.every(byId)) return; // вещь успели удалить
  if (!k.endsWith('+tuck')) state.hem = [...new Set([...(state.hem ?? []), C.key(ids)])];
  await commit({ [k]: blob }); shots.add(k);
}
/** Вещи по две сразу, потом образ на экране и два соседних по стрелкам. Готовое сохраняется сразу. */
async function auto(opt = {}) {
  if (busy) return showBusy();
  const raw = opt.items ?? (opt.ids ? [] : rawItems()), bad = [];
  busy = { done: 0, all: raw.length + 1, text: raw.length ? 'Делаю вещи ровными' : 'Надеваю вещи' };
  showBusy();
  let stop = null, shown = false;
  try {
    const queue = [...raw];
    await Promise.all([1, 2].map(async () => {
      for (let i; !stop && (i = queue.shift());) {
        try {
          const p = await cleanItem(i, (await store.pic(`${i.id}:o`)) ?? (await store.pic(i.id)));
          if (!byId(i.id)) continue;
          const auto1 = i.name === C.autoName(i.type, i.color), pics = { [i.id]: p.blob };
          Object.assign(i, { cut: true, pretty: true, skip: false, ...(i.sure ? {} : { color: p.color }) });
          if (auto1) i.name = C.autoName(i.type, i.color);
          for (const k of shots) if (k.slice(5).split('+').includes(i.id)) { pics[k] = null; shots.delete(k); }
          await commit(pics);
        } catch (e) { if (e instanceof Stop) stop = e; else bad.push(i.name); }
        tick(`Вещи: готово ${Math.min(busy.done + 1, raw.length)} из ${raw.length}`, 1);
      }
    }));
    if (stop) throw stop;
    if (!opt.ids && !worn() && raw.length) look = null;
    const ids = [...(opt.ids ?? currentLook())];
    if (ids.length && things(ids).every((i) => i.cut) && !missing().length) {
      tick('Надеваю вещи на манекен');
      await shootLook(ids, await studio());
      shown = true;
    }
  } catch (e) { stop = e; }
  busy = null;
  if (stop) return failed(stop, opt);
  if (shown) { tab = 'today'; onMe = asPhoto = true; localStorage.onMe = '1'; }
  if (opt.back && byId(opt.back)) openItem(opt.back); else if (sheet?.kind === 'busy') closeDlg(); else render();
  if (shown && !opt.back) scrollTo(0, 0);
  toast(bad.length ? `Не получилось: ${bad.join(', ')}. Попробуйте ещё раз или снимите при свете.` : shown ? 'Готово. Меняйте вещи стрелками.' : missing().length ? `Вещи готовы. Для образа добавьте ${missing().join(' и ')}.` : 'Готово', bad.length ? 7000 : 3200);
  if (shown && !opt.ids) nearby();
}
/** Соседние по стрелкам образы готовим тихо, пока человек смотрит на первый. */
async function nearby() {
  try { const room = await studio(); for (const ids of C.toShoot(state, currentLook(), shots, [], 2)) { if (shots.has(lookKey(ids))) continue; await shootLook(ids, room); if (!dlg.open && tab === 'today') render(); } } catch {}
}
function failed(e, opt) {
  retry = opt;
  open('fail', 'Не получилось', `<p style="margin-top:0">${esc(e.message)}</p><button class="btn" style="width:100%" data-act="again">Попробовать ещё раз</button><button class="pill big" style="width:100%" data-act="close">Позже</button><button class="link" data-act="byHand">Сделать самому через Gemini</button>`);
}
let retry = {};

/* ---- запасной путь вручную через Gemini: запрос, фото, результат ---- */
let job = null;     // { prompt, file, done(file) }
let gem = null;     // что делаем: { id } вещь или { look } образ; solo: вернуться в карточку; fix: исправляем вторым запросом
let ready = null;   // картинка, которую человек сравнивает со своим фото
const rawItems = () => state.items.filter((i) => i.type && !i.pretty && !i.same);
const canShare = () => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); } catch { return false; } };
const link = '<a class="pill" href="https://gemini.google.com/app" target="_blank" rel="noopener">Открыть Gemini</a>';
const steps = () => {
  const share = canShare(), { fix } = gem;
  const many = gem.all || gem.looks;
  const copy = fix ? 'Скопируйте запрос на исправление' : many ? 'Скопируйте запрос' : gem.look ? 'Скопируйте запрос. Для образа он свой, не такой, как для вещей' : 'Скопируйте запрос. Он один для всех вещей';
  const send = fix ? 'Вставьте его в тот же чат Gemini. Фото добавлять заново не нужно' : share ? 'Отправьте эту картинку в Gemini и вставьте запрос. Если Gemini нет в списке, сохраните её в Фото и добавьте в Gemini сами' : 'Нажмите на картинку и держите, затем «Сохранить в Фото». Откройте Gemini, добавьте её и вставьте запрос';
  return `<ol class="steps"><li><p>${copy}</p><button class="btn" data-act="gCopy" disabled>Скопировать запрос</button></li><li><p>${send}</p>${fix ? '' : '<img class="send" id="gimg" alt="Эту картинку нужно отправить в Gemini" hidden>'}<div class="row wrap">${share && !fix ? '<button class="pill" data-act="gShare" disabled>Отправить картинку</button>' : ''}${link}</div></li><li><p>Сохраните ответ Gemini в Фото, вернитесь сюда и выберите его</p><div class="row wrap"><button class="pill" data-act="gPick">Выбрать готовую</button>${navigator.clipboard?.read ? '<button class="pill" data-act="gPaste">Вставить скопированную</button>' : ''}</div></li></ol>
<div class="row between"><button class="link" data-act="gFix">${fix ? 'Начать заново с моего фото' : 'Вышло непохоже?'}</button>${gem.id && !gem.solo ? '<button class="link" data-act="gSkip">Пропустить вещь</button>' : ''}</div>`;
};
const studio = async () => (await fetch('./img/studio.jpg')).blob();
const original = async (i) => (i.pretty ? null : await store.pic(`${i.id}:o`)) ?? (await store.pic(i.id));
/** Все новые вещи и манекен за один заход. */
function gemAll(opt = {}) {
  const raw = rawItems().filter((i) => !i.skip);
  if (!raw.length) return gemDone();
  const b = opt.batch ?? C.batch(state, raw, shots.size > 0), left = raw.filter((i) => !b.items.includes(i)).length;
  if (b.items.length === 1) return gemItem(b.items[0].id);
  const me = (gem = { all: b, fix: !!opt.fix });
  open('gem', b.look ? 'Вещи и манекен сразу' : 'Все вещи сразу', `<p style="margin-top:0">Один раз сходите в Gemini. ${b.look ? 'Он вернёт одну картинку: одетый манекен и каждую вещь отдельно.' : 'Он вернёт одну картинку со всеми вещами.'} Дальше приложение разложит всё само.${left ? ` Ещё ${left} ${C.plural(left, 'вещь', 'вещи', 'вещей')} сделаем следующим заходом.` : ''} Фото уйдут в ваш аккаунт Gemini.</p>${steps()}`, { id: 'all' });
  setJob(null);
  (async () => {
    const pics = await Promise.all(b.items.map(original)), blob = await allSheet(pics, b.look ? await studio() : null);
    if (gem !== me) return;
    setJob({ prompt: C.ASK[me.fix ? 'fix' : b.look ? 'all' : 'items'], file: new File([blob], 'veshchi.jpg', { type: 'image/jpeg' }), async done(f) {
      const r = await cutAll(f, b.items.length, b.look);
      if (gem === me) allCheck(b, r);
    } });
  })().catch((e) => toast(e.message));
}
function allCheck(b, r) {
  $('#toast').hidePopover();
  const at = b.items.map((i, n) => ({ i, ...r.items[n], url: URL.createObjectURL(r.items[n].blob), ok: true })).filter((x) => !x.i.pretty);
  ready = { b, at, look: r.look, url: r.look && URL.createObjectURL(r.look) };
  open('check', 'Похоже на ваши вещи?', `${r.look ? `<img class="edit" style="height:300px" src="${ready.url}" alt="Образ на манекене">` : ''}<p>Слева ваше фото, справа готовая картинка. Если вещь не похожа, снимите с неё отметку: остальные сохранятся, а её сделаем заново.</p>${at.map((x, n) => `<div><div class="pair small"><img data-pic="${x.i.id}:o" alt="Ваше фото"><img src="${x.url}" alt="Готовая картинка"></div><button class="pill" style="width:100%;margin-top:8px" data-act="gKeep" data-n="${n}" aria-pressed="true">${esc(x.i.name)}: похоже ✓</button></div>`).join('')}<button class="btn" style="width:100%" data-act="gAllYes">Сохранить</button><button class="pill big" style="width:100%" data-act="gAllNo">Всё непохоже, исправить</button>`, { id: 'all' });
}
/** Настоящие фото сразу для трёх сочетаний. */
function looksGem(opt = {}) {
  const sets = opt.sets ?? C.toShoot(state, currentLook(), shots, look?.all?.map((l) => l.ids));
  if (sets.length < 2) return lookSheet(opt);
  if (sets.length < 3) sets.push([...sets[0]]); // лист всегда на три места, повтор потом отбрасываем
  const n = new Set(sets.map(C.key)).size;
  const me = (gem = { looks: sets, fix: !!opt.fix });
  open('gem', `${n === 3 ? 'Три' : 'Два'} образа сразу`, `<p style="margin-top:0">Gemini наденет вещи на манекен сразу для ${n === 3 ? 'трёх' : 'двух'} сочетаний. Потом стрелки будут показывать эти фото.</p>${steps()}<button class="link" data-act="gOne">Сделать только этот образ</button>`, { id: 'looks' });
  setJob(null);
  (async () => {
    const pics = await Promise.all(sets.map((ids) => Promise.all(things(ids).map((i) => store.pic(i.id)))));
    const blob = await looksSheet(pics, await studio());
    if (gem !== me) return;
    setJob({ prompt: C.ASK[me.fix ? 'fix' : 'looks'], file: new File([blob], 'obrazy.jpg', { type: 'image/jpeg' }), async done(f) {
      const r = await cutLooks(f, sets.length);
      if (gem !== me) return;
      $('#toast').hidePopover();
      ready = { sets, r };
      open('check', 'Всё надето верно?', `<p style="margin-top:0">Проверьте, что на каждом манекене именно те вещи, что подписаны.</p>${sets.slice(0, n).map((ids, n) => `<figure class="one"><img class="edit" style="height:330px" src="${URL.createObjectURL(r[n])}" alt="Образ ${n + 1}"><figcaption>${esc(things(ids).map((i) => i.name).join(', '))}</figcaption></figure>`).join('')}<button class="btn" style="width:100%" data-act="gLooksYes">Верно, сохранить</button><button class="pill big" style="width:100%" data-act="gLooksNo">Неверно, исправить</button>`, { id: 'looks' });
    } });
  })().catch((e) => toast(e.message));
}
/** Вещи по одной: своё фото -> картинка как в каталоге. */
function gemItem(id = null, opt = {}) {
  const left = rawItems().filter((i) => !i.skip), i = (id && byId(id)) || left[0];
  if (!i) return gemDone();
  gem = { id: i.id, ...opt };
  open('gem', i.name, `<p style="margin-top:0">${gem.solo ? '' : left.length > 1 ? `Осталось вещей: ${left.length}. ` : 'Последняя вещь. '}Gemini сделает из фото ровную картинку, как в каталоге. Фото уйдёт в ваш аккаунт Gemini.</p>${steps()}`, { id: i.id });
  setJob(null);
  (async () => {
    const o = (await store.pic(`${i.id}:o`)) ?? (await store.pic(i.id));
    if (!o || gem?.id !== i.id) return;
    setJob({ prompt: C.ASK[gem.fix ? 'fix' : 'item'], file: new File([o], 'veshch.jpg', { type: o.type || 'image/jpeg' }), async done(f) {
      const p = await prepare(f);
      if (!p.cut) return toast('На картинке остался фон. Напишите в Gemini: «сделай фон чисто белым» и выберите новую.', 7000);
      if (gem?.id === i.id) gemCheck(i, p);
    } });
  })().catch((e) => toast(e.message));
}
function gemCheck(i, p) {
  $('#toast').hidePopover();
  ready = { id: i.id, p, url: URL.createObjectURL(p.blob) };
  open('check', 'Похоже на вашу вещь?', `<div class="pair"><figure><img data-pic="${i.id}:o" alt="Ваше фото"><figcaption>Ваше фото</figcaption></figure><figure><img src="${ready.url}" alt="Готовая картинка"><figcaption>Готовая</figcaption></figure></div><p>Сверьте цвет, длину, карманы и рисунок.</p><button class="btn" style="width:100%" data-act="gYes">Похоже, сохранить</button><button class="pill big" style="width:100%" data-act="gNo">Непохоже, исправить</button>`, { id: i.id });
}
function gemDone() {
  gem = null;
  const ok = missing().length === 0, worn1 = ok && shots.size > 0;
  open('done', 'Готово', `<h2>Вещи готовы</h2><p>${worn1 ? 'Образ уже на манекене, вещи меняются стрелками.' : ok ? 'Теперь их можно надеть на манекен. Gemini сделает одно фото, где весь образ надет по-настоящему.' : `Чтобы собрать образ, добавьте ещё ${missing().join(' и ')}.`}</p><button class="btn" style="width:100%" data-act="${worn1 ? 'gShow' : ok ? 'gLook' : 'add'}">${worn1 ? 'Показать на манекене' : ok ? 'Сделать фото образа' : 'Добавить фото'}</button><button class="pill big" style="width:100%" data-act="close">Позже</button>`);
}
function lookSheet(opt = {}) {
  const ids = [...currentLook()], k = lookKey(ids);
  gem = { look: k, fix: !!opt.fix };
  open('gem', 'Фото образа', `<p style="margin-top:0">Gemini наденет эти вещи на манекен. Фото сохранится для этого сочетания, и стрелки будут его показывать.</p>${steps()}`, { id: k });
  setJob(null);
  (async () => {
    const pics = (await Promise.all(things(ids).map((i) => store.pic(i.id)))).filter(Boolean);
    const blob = await sheetOf(pics, await (await fetch('./img/studio.jpg')).blob());
    if (gem?.look !== k) return;
    setJob({ prompt: C.ASK[gem.fix ? 'fix' : 'look'], file: new File([blob], 'obraz.jpg', { type: 'image/jpeg' }), async done(f) {
      await commit({ [k]: await jpeg(draw(await decode(f), 1400), 0.88) });
      shots.add(k); asPhoto = onMe = true; localStorage.onMe = '1'; toast('Готово. Фото сохранено для этого образа.');
      if (dlg.open) closeDlg(); else render();
    } });
  })().catch((e) => toast(e.message));
}
function setJob(j) {
  job = j;
  for (const b of dlg.querySelectorAll('[data-act=gShare],[data-act=gCopy]')) b.disabled = !j;
  const g = $('#gimg');
  if (j && g) { const u = URL.createObjectURL(j.file); g.src = u; g.hidden = false; setTimeout(() => URL.revokeObjectURL(u), 18e5); }
}
/** На странице без https новый способ копирования закрыт, старый работает. */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = document.createElement('textarea');
  t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
  (dlg.open ? dlg : document.body).append(t);
  t.focus({ preventScroll: true }); t.select(); t.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}
/* ---- гардероб ---- */
const card = (i, note, hot) => `<button class="thing" data-act="item" data-id="${i.id}">${img(i)}<b>${esc(i.name)}</b><span class="${hot ? 'hot' : ''}">${note}</span></button>`;
let grid = false, hangGroup = 'top', hangAt = null; // шкаф: какой ряд открыт и какая вещь посередине
const hanger = '<svg viewBox="0 0 124 80" aria-hidden="true"><path d="M62 42V32c9-3 12-10 9-18-3-9-17-9-18 1"/><path d="M8 74 62 42l54 32"/></svg>';
const onRail = (g) => state.items.filter((i) => i.type && !i.same && !i.wash && C.group(i) === g);
const SHORT = { top: 'Верх', outer: 'Куртки', bottom: 'Низ', shoes: 'Обувь', acc: 'Ещё' };
function rack() {
  document.body.dataset.tone = 'rack';
  const G = Object.keys(SHORT).filter((g) => onRail(g).length);
  if (!G.includes(hangGroup)) hangGroup = G[0];
  const list = onRail(hangGroup);
  return `<div class="rack" data-g="${hangGroup}"><i class="lamp"></i><i class="rail"></i><div class="rail3d">${list.map((i) => `<button class="hang" data-act="hang" data-id="${i.id}" aria-label="${esc(i.name)}, надеть">${hanger}<img data-hang="${i.id}" alt="" draggable="false" class="${i.cut ? '' : 'raw'}"></button>`).join('')}</div></div>
<div class="rname"><b id="hn"></b><span>Коснитесь, чтобы надеть</span></div>
<div class="row chips">${G.map((g) => `<button class="pill" aria-pressed="${g === hangGroup}" data-act="rail" data-v="${g}">${SHORT[g]}</button>`).join('')}</div>
<div class="row between"><button class="link" data-act="hangInfo">О вещи</button><button class="link" data-act="grid" data-v="1">Все вещи списком</button></div>`;
}
/** Посередине: вещь, на которой остановились, иначе надетая сейчас, иначе средняя. */
function rackAt() {
  const l = onRail(hangGroup), on = currentLook(), n = l.findIndex((i) => i.id === hangAt), m = l.findIndex((i) => on.includes(i.id));
  return n >= 0 ? n : m >= 0 ? m : Math.floor((l.length - 1) / 2);
}
function startRack() {
  const el = $('.rack');
  if (!el) return Rack.stop();
  Rack.start(el, {
    at: rackAt(),
    load(im) { if (im.dataset.hang) { const id = im.dataset.hang; delete im.dataset.hang; urlOf(id).then((u) => { if (u) im.src = u; }); } },
    show(id) { hangAt = id; const h = $('#hn'); if (h) h.textContent = byId(id)?.name ?? ''; },
  });
}
function viewCloset() {
  document.body.dataset.tone = 'plain';
  const t = today(), n = state.items.length;
  const head = `<div class="row between"><h1>Гардероб</h1><div class="row"><button class="pill round" data-act="settings" aria-label="Настройки"><svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" stroke-width="2" fill="none"><path d="M2 6h8M16 6h4M2 16h4M12 16h8"/><circle cx="13" cy="6" r="3"/><circle cx="9" cy="16" r="3"/></svg></button><button class="btn round" data-act="add" aria-label="Добавить вещи">+</button></div></div>
<div class="row" style="gap:18px;margin:8px 0 4px">${[['things', 'Вещи'], ['looks', 'Образы'], ['log', 'История']].map(([k, l]) => `<button class="${part === k ? 'link' : ''}" style="min-height:44px;font-weight:600" aria-pressed="${part === k}" data-act="part" data-v="${k}">${l}</button>`).join('')}</div>`;
  if (part === 'looks') return head + (state.looks.length ? state.looks.map((l) => `<div class="line"><div class="mini">${things(l.ids).map((i) => img(i)).join('')}</div><div class="row" style="margin-top:10px"><button class="pill" data-act="useLook" data-id="${l.id}">Надеть сегодня</button><button class="link" data-act="dropLook" data-id="${l.id}">Удалить</button></div></div>`).join('') : '<p style="margin-top:16px">Здесь будут образы, которые вы сохраните на экране «Сегодня».</p>');
  if (part === 'log') return head + (state.wears.length ? [...state.wears].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 90).map((w) => `<div class="line"><b>${cap(human(w.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</b><div class="mini" style="margin-top:8px">${things(w.ids).map((i) => img(i)).join('')}</div></div>`).join('') : '<p style="margin-top:16px">Нажмите «Надеваю» на экране «Сегодня», и день появится здесь.</p>');
  if (!n) return head + '<div class="stack" style="margin-top:20px"><p>Пока пусто. Начните с 15–20 вещей, которые носите чаще всего.</p><button class="btn" data-act="add">Добавить вещи</button></div>';
  if (!grid && Object.keys(SHORT).some((g) => onRail(g).length)) return head + todoBanner() + rack();
  const raw = rawItems(), wash = state.items.filter((i) => i.wash);
  const F = [['all', 'Все'], ['idle', 'Давно не носили'], ...(raw.length ? [['raw', `Без картинки: ${raw.length}`]] : []), ...(wash.length ? [['wash', `Стирка: ${wash.length}`]] : []), ...Object.entries(C.GROUPS)];
  if (!F.some((f) => f[0] === filter)) filter = 'all';
  const idleOf = new Map(state.items.map((i) => [i.id, C.idle(state, i, t)]));
  let list = { all: state.items, raw, wash, idle: state.items.filter((i) => idleOf.get(i.id) >= 30) }[filter] ?? state.items.filter((i) => C.group(i) === filter);
  list = [...list].sort((a, b) => (filter === 'idle' ? idleOf.get(b.id) - idleOf.get(a.id) : Object.keys(C.GROUPS).indexOf(C.group(a)) - Object.keys(C.GROUPS).indexOf(C.group(b))));
  return `${head}${todoBanner()}<div class="row between"><b>${n} ${C.plural(n, 'вещь', 'вещи', 'вещей')}</b>${state.items.some((i) => i.type && !i.wash) ? '<button class="link" data-act="grid" data-v="">На вешалках</button>' : ''}</div><div class="scroll">${F.map(([k, l]) => `<button class="pill" aria-pressed="${filter === k}" data-act="filter" data-v="${k}">${l}</button>`).join('')}</div>
${list.length ? `<div class="grid">${list.map((i) => { const s = C.stats(state, i.id, t); return card(i, i.same ? 'второе фото' : !i.type ? 'подписать' : i.wash ? 'в стирке' : s.since == null ? 'не надевали' : s.since <= 0 ? 'сегодня' : s.since === 1 ? 'вчера' : `${days(s.since)} назад`, !i.type || idleOf.get(i.id) >= 60); }).join('')}</div>` : `<p style="margin-top:20px">${filter === 'idle' ? 'Всё в деле: нет вещей, которые лежат дольше 30 дней.' : 'Здесь пока ничего нет.'}</p>`}`;
}
async function addFiles(files) {
  const made = [];
  for (const [n, f] of files.entries()) {
    toast(files.length > 1 ? `Добавляю: ${n + 1} из ${files.length}` : 'Добавляю', 60000);
    await new Promise((r) => setTimeout(r, 30));
    try {
      const p = await prepare(f), id = uid();
      state.items.push({ id, name: 'Новая вещь', type: null, color: p.color, warm: 1, rain: false, wash: false, price: null, added: today(), cut: p.cut, pretty: p.clean });
      try { await commit({ [id]: p.blob, [`${id}:o`]: p.original }); } catch { state.items.pop(); break; }
      made.push(id);
    } catch (e) { toast(e.message); }
  }
  navigator.storage?.persist?.().catch(() => {});
  if (!made.length) return;
  toast('Готово');
  tab = 'closet'; part = 'things'; filter = 'all'; grid = true; sorted = []; render();
  sortNext(made[0]);
}
const typeChips = (cur, act) => `<div class="row wrap">${Object.entries(C.TYPES).map(([k, [l]]) => `<button class="pill" aria-pressed="${cur === k}" data-act="${act}" data-v="${k}">${l}</button>`).join('')}</div>`;
const colorChips = (cur, act) => `<div class="row wrap" style="gap:12px">${Object.entries(C.COLORS).map(([k, [l, h]]) => `<button class="sw" style="--c:${h}" aria-pressed="${cur === k}" aria-label="${l}" data-act="${act}" data-v="${k}"></button>`).join('')}</div>`;
/* Разбор новых фото: одно фото, один вопрос, одно нажатие. */
let sorted = [], sortAt = null;
const NEXT_TYPES = [['Верх', ['tee', 'shirt', 'sweater', 'hoodie']], ['Верхняя одежда', ['jacket', 'coat']], ['Низ', ['pants', 'jeans', 'shorts']], ['Обувь', ['sneakers', 'boots', 'sandals']], ['Остальное', ['hat', 'scarf', 'bag', 'other']]];
const todoItems = () => state.items.filter((i) => !i.type && !i.same);
function sortNext(id = null) {
  const left = todoItems(), i = (id && byId(id)) || left[0];
  if (!i) return sortDone();
  sortAt = i.id;
  open('sort', 'Что на фото?', `<p style="margin-top:0">${left.length > 1 ? `Осталось ${left.length} фото. ` : 'Последнее фото. '}Нажмите, что это.</p>
<img class="edit" style="height:210px" data-pic="${i.id}" alt="Новая вещь">
${NEXT_TYPES.map(([g, l]) => `<div><p class="cap">${g}</p><div class="row wrap">${l.map((k) => `<button class="pill" data-act="sortAs" data-v="${k}">${C.TYPES[k][0]}</button>`).join('')}</div></div>`).join('')}
<div class="row between">${sorted.length ? '<button class="link" data-act="sortBack">Вернуться к прошлому</button>' : '<span></span>'}<button class="link" data-act="sortDrop">Удалить это фото</button></div>`);
  dlg.scrollTop = 0;
}
function missing() {
  const has = (...s) => state.items.some((i) => s.includes(C.slot(i)));
  return [!has('top', 'mid') && 'верх: футболку, рубашку или свитер', !has('bottom') && 'низ: брюки или джинсы'].filter(Boolean);
}
function sortDone() {
  const n = sorted.length, m = missing(), raw = rawItems().length;
  sorted = [];
  if (!n) return closeDlg();
  render();
  open('done', 'Готово', `<h2>${n} ${C.plural(n, 'вещь добавлена', 'вещи добавлены', 'вещей добавлено')}</h2><p>${m.length ? `Чтобы собрать образ, добавьте ещё ${m.join(' и ')}.` : 'Осталось нажать одну кнопку.'}</p>${raw ? '<p style="font-size:15px">Для этого фото вещей уйдут в сервис Cloudflare. По его правилам, там они не хранятся.</p>' : ''}<button class="btn" style="width:100%" data-act="${raw ? 'auto' : m.length ? 'add' : 'showLook'}">${raw ? (m.length ? 'Убрать фон с фото' : 'Одеть манекен') : m.length ? 'Добавить фото' : 'Показать образ'}</button><button class="pill big" style="width:100%" data-act="${raw && m.length ? 'add' : 'close'}">${raw && m.length ? 'Сначала добавить ещё фото' : 'Посмотреть все вещи'}</button>`);
}
const banner = (act, title, text) => `<button class="banner" data-act="${act}"><span><b>${title}</b><br>${text}</span><span class="btn">Начать</span></button>`;
function todoBanner() {
  const n = todoItems().length, r = rawItems().length;
  if (n) return banner('sort', `${n} ${C.plural(n, 'фото ждёт', 'фото ждут', 'фото ждут')} подписи`, `Отметьте, что на ${n > 1 ? 'них, и вещи попадут' : 'нём, и вещь попадёт'} в образы`);
  return r ? banner('auto', `${r} ${C.plural(r, 'новая вещь', 'новые вещи', 'новых вещей')}`, 'Приложение само наденет на манекен') : '';
}

let showOrig = false, erasing = null;
const opened = new Set();
const fold = (k, title, html) => `<details data-fold="${k}" ${opened.has(k) ? 'open' : ''}><summary>${title}</summary><div class="stack">${html}</div></details>`;
function openItem(id) {
  const i = byId(id);
  if (!i) return closeDlg();
  if (!i.type) return sortNext(id);
  const s = C.stats(state, id, today());
  if (!(sheet?.kind === 'item' && sheet.id === id)) { showOrig = false; erasing = null; opened.clear(); }
  const warm = ['top', 'mid', 'outer'].includes(C.slot(i)), wet = ['outer', 'shoes'].includes(C.slot(i));
  open('item', i.name, `
<img class="edit" data-pic="${showOrig ? `${id}:o` : id}" alt="${esc(i.name)}">
<div class="nums" style="justify-content:center"><div><b>${s.count}</b>${C.plural(s.count, 'раз надето', 'раза надето', 'раз надето')}</div>${s.perWear ? `<div><b>${money(s.perWear)}</b>за один выход</div>` : ''}${s.last ? `<div><b>${human(s.last, { day: 'numeric', month: 'short' })}</b>последний раз</div>` : ''}</div>
${i.pretty || i.same ? '' : '<button class="btn" style="width:100%" data-act="redo">Убрать фон</button>'}
<button class="pill big" style="width:100%" data-act="wash">${i.wash ? 'Вернуть из стирки' : 'Отложить в стирку'}</button>
<div>${fold('kind', 'Исправить тип и цвет', `${typeChips(i.type, 'setType')}<h3>Цвет</h3>${colorChips(i.color, 'setColor')}`)}
${fold('more', `Название, цена${warm || wet ? ', погода' : ''}`, `<label class="f">Название<input type="text" data-set="name" maxlength="60" value="${esc(i.name)}"></label><label class="f">Цена, ${state.settings.cur}<input type="number" inputmode="decimal" min="0" data-set="price" value="${i.price ?? ''}" placeholder="Можно не указывать"></label>${warm ? `<h3>Насколько тёплая</h3><div class="row wrap">${['Лёгкая', 'Чуть греет', 'Тёплая', 'Очень тёплая'].map((l, n) => `<button class="pill" aria-pressed="${i.warm === n}" data-act="setWarm" data-v="${n}">${l}</button>`).join('')}</div>` : ''}${wet ? `<button class="check plain" data-act="rain" aria-pressed="${i.rain}"><i>${i.rain ? '✓' : ''}</i>Не промокает в дождь</button>` : ''}`)}
${['outer', 'mid', 'top', 'bottom', 'shoes'].includes(C.slot(i)) ? fold('back', i.back ? 'Фото сзади добавлено' : 'Добавить фото сзади', `<p>Нужно, если сзади есть рисунок, надпись или карман. Когда вы повернёте манекен, спина будет настоящей, а не придуманной.</p>${i.back ? `<img class="edit" data-pic="${id}:b" alt="${esc(i.name)} сзади">` : ''}<div class="row wrap"><button class="pill" data-act="backPhoto">${i.back ? 'Заменить' : 'Выбрать фото'}</button>${i.back ? '<button class="link" data-act="backDrop">Убрать</button>' : ''}</div>`) : ''}
${fold('pic', 'Картинка', `<div class="row wrap"><button class="pill" aria-pressed="${showOrig}" data-act="orig">Показать моё фото</button>${i.cut && !showOrig ? `<button class="pill" aria-pressed="${!!erasing}" data-act="erase">Стереть остаток фона</button>` : ''}${i.pretty ? '<button class="pill" data-act="redo">Сделать заново</button>' : ''}<button class="pill" data-act="gSolo">Сделать через Gemini</button></div>${erasing ? '<p>Коснитесь на картинке места, где остался фон. <button class="link" data-act="eraseUndo">Вернуть как было</button></p>' : ''}`)}</div>
<div class="row between"><button class="link" data-act="del">Удалить вещь</button><button class="btn" data-act="close">Готово</button></div>`, { id });
}
dlg.addEventListener('toggle', (e) => { const k = e.target.dataset?.fold; if (k) e.target.open ? opened.add(k) : opened.delete(k); }, true);

/* ---- поездки ---- */
function viewTrips() {
  document.body.dataset.tone = 'plain';
  const t = trip && state.trips.find((x) => x.id === trip);
  if (!t) {
    const l = [...state.trips].sort((a, b) => (a.start < b.start ? 1 : -1));
    return `<div class="row between"><h1>Поездки</h1><button class="btn round" data-act="newTrip" aria-label="Новая поездка">+</button></div>${l.length ? `<div style="margin-top:18px">${l.map((x) => { const all = [...new Set(x.plan.flatMap((d) => d.ids))]; return `<button class="line" style="width:100%;text-align:left;display:block" data-act="trip" data-id="${x.id}"><h2>${esc(x.city.name)}, ${days(x.days)}</h2><p>с ${human(x.start)}, в сумке ${x.packed.filter((p) => all.includes(p)).length} из ${all.length}</p></button>`; }).join('')}</div>` : '<div class="stack" style="margin-top:18px"><p>Укажите город и даты. Приложение подберёт образы на каждый день так, чтобы везти меньше вещей.</p><button class="btn" data-act="newTrip">Собрать поездку</button></div>'}`;
  }
  const all = things([...new Set(t.plan.flatMap((d) => d.ids))]), packed = all.filter((i) => t.packed.includes(i.id)).length;
  return `<button class="link" data-act="trip" data-id="">Все поездки</button><h1>${esc(t.city.name)}, ${days(t.days)}</h1><p style="margin:8px 0 16px;font-weight:600">${all.length} ${C.plural(all.length, 'вещь', 'вещи', 'вещей')} на ${days(t.days)}</p>
${t.plan.map((d, n) => `<div class="line"><div class="row between"><b>${cap(human(d.date, { weekday: 'long', day: 'numeric', month: 'short' }))}</b><span>${d.w.guess ? `примерно ${deg(d.w.feel)}` : `${deg(d.w.t ?? d.w.feel)}, ${d.w.rain ? 'дождь' : 'без дождя'}`}</span></div>${d.ids.length ? `<div class="mini" style="margin-top:8px">${things(d.ids).map((i) => `<button data-act="swapTrip" data-id="${i.id}" data-n="${n}" aria-label="${esc(i.name)}, заменить">${img(i)}</button>`).join('')}</div>` : '<p>Не хватает вещей для образа</p>'}</div>`).join('')}
<div class="line"><h2>В сумке ${packed} из ${all.length}</h2>${all.map((i) => `<button class="check" data-act="pack" data-id="${i.id}" aria-pressed="${t.packed.includes(i.id)}"><i>${t.packed.includes(i.id) ? '✓' : ''}</i><span>${esc(i.name)}${i.wash ? ' (в стирке)' : ''}</span></button>`).join('')}</div>
<div class="row between"><button class="pill" data-act="replan">Обновить погоду и подобрать заново</button></div><button class="link" data-act="delTrip">Удалить поездку</button>`;
}
async function buildTrip(t) {
  let w = null;
  try { w = await forecast(t.city); } catch { toast('Погода не загрузилась, подбираю примерно.'); }
  t.plan = C.planTrip(state, t, w).days.map((d) => ({ ...d, w: { guess: false, ...d.w } }));
}
let draft = null;
function tripForm() {
  draft ??= { city: null, start: C.addDays(today(), 1), days: 3, feel: season() };
  const far = C.diffDays(today(), draft.start) + draft.days > 16;
  open('trip', 'Новая поездка', `<button class="pill big" style="width:100%" data-act="tripCity">${draft.city ? esc(draft.city.name) : 'Выбрать город'}</button>
<label class="f">Первый день<input type="date" data-draft="start" min="${today()}" value="${draft.start}"></label>
<h3>Сколько дней</h3><div class="row"><button class="pill round" data-act="tripDays" data-v="-1" aria-label="Меньше">−</button><b style="font-size:24px;min-width:40px;text-align:center">${draft.days}</b><button class="pill round" data-act="tripDays" data-v="1" aria-label="Больше">+</button></div>
${far ? `<h3>Прогноза на все дни ещё нет. Как там примерно?</h3><div class="row wrap">${[[0, 'Мороз'], [8, 'Холодно'], [16, 'Прохладно'], [22, 'Тепло'], [29, 'Жарко']].map(([v, l]) => `<button class="pill" aria-pressed="${draft.feel === v}" data-act="tripFeel" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
<button class="btn" style="width:100%" data-act="tripGo" ${draft.city ? '' : 'disabled'}>Подобрать вещи</button>`);
}

/* ---- покупки ---- */
function viewBuy() {
  document.body.dataset.tone = 'plain';
  const t = today();
  return `<div class="row between"><h1>Брать или нет?</h1><button class="btn round" data-act="newWish" aria-label="Добавить покупку">+</button></div>${state.wishes.length ? `<div style="margin-top:18px">${state.wishes.map((w) => { const j = C.judge(state, w); return `<button class="line row" style="width:100%;text-align:left" data-act="wish" data-id="${w.id}">${w.pic ? `<img data-pic="${w.id}" alt="" style="width:76px;height:92px;object-fit:contain">` : `<i class="sw" style="--c:${C.COLORS[w.color][1]}"></i>`}<span class="grow"><b style="font-size:18px">${esc(w.name)}</b><br>${j.matches.length ? `Сочетается с ${j.matches.length}` : 'Не с чем носить'}${j.similar.length ? ', похожая уже есть' : ''}${w.until ? `<br>${w.until > t ? `Ждём до ${human(w.until)}` : '<b>Срок вышел. Всё ещё хочется?</b>'}` : ''}</span></button>`; }).join('')}</div>` : '<div class="stack" style="margin-top:18px"><p>Добавьте вещь, которую хочется купить. Приложение покажет, с чем её носить и нет ли у вас похожей.</p><button class="btn" data-act="newWish">Добавить покупку</button></div>'}`;
}
let wd = null; // черновик покупки
function wishForm() {
  wd ??= { type: null, color: 'black', name: '', price: null, p: null };
  open('wishNew', 'Что хочется купить?', `${wd.url ? `<img class="edit" src="${wd.url}" alt="">` : ''}<button class="pill" data-act="wishPhoto">${wd.p ? 'Другое фото' : 'Добавить фото или скриншот'}</button>
<h3>Тип</h3>${typeChips(wd.type, 'wType')}<h3>Цвет</h3>${colorChips(wd.color, 'wColor')}
<label class="f">Цена, ${state.settings.cur}<input type="number" inputmode="decimal" min="0" data-wish="price" value="${wd.price ?? ''}"></label>
<button class="btn" style="width:100%" data-act="wishGo" ${wd.type ? '' : 'disabled'}>Проверить</button>`);
}
function openWish(id) {
  const w = state.wishes.find((x) => x.id === id), j = C.judge(state, w), t = today();
  const row = (l) => `<div class="mini">${l.slice(0, 12).map((i) => img(i)).join('')}</div>`;
  open('wish', w.name, `${w.pic ? `<img class="edit" data-pic="${id}" alt="">` : ''}${w.price ? `<h2>${money(w.price)}</h2><p>Если носить раз в неделю весь год, один выход обойдётся в ${money(w.price / 52)}.</p>` : ''}
<h3>${j.matches.length ? `Сочетается с ${j.matches.length} ${C.plural(j.matches.length, 'вашей вещью', 'вашими вещами', 'вашими вещами')}` : 'В гардеробе не с чем носить'}</h3>${row(j.matches)}
${j.similar.length ? `<div class="box"><h3>Похожая уже есть</h3>${row(j.similar)}<p>${j.similar.slice(0, 2).map((i) => `${esc(i.name)}: без дела ${days(C.idle(state, i, t))}`).join('<br>')}</p></div>` : '<p>Похожих вещей у вас нет.</p>'}
<div class="row"><button class="btn grow" data-act="wishWait">${w.until && w.until > t ? `Ждём до ${human(w.until)}` : 'Подождать 7 дней'}</button><button class="pill big" data-act="wishBought">Куплено</button></div><button class="link" data-act="wishDel">Удалить из списка</button>`, { id });
}

/* ---- окна ---- */
function open(kind, title, html, data = {}) {
  const same = sheet?.kind === kind && sheet.id === data.id, y = same ? dlg.scrollTop : 0;
  sheet = { kind, ...data };
  dlg.innerHTML = `<div class="head"><h2 id="dt">${esc(title)}</h2><button class="pill" data-act="close">Закрыть</button></div><div class="in">${html}</div>`;
  dlg.setAttribute('aria-labelledby', 'dt');
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = y;
  hydrate(dlg);
}
function closeDlg() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => { sheet = null; erasing = null; gem = job = null; if (ready) URL.revokeObjectURL(ready.url); ready = null; if (wd?.url) URL.revokeObjectURL(wd.url); wd = null; render(); });
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDlg(); });

function swapSheet(title, cur, on, slotName) {
  const list = state.items.filter((i) => i.type && !on.includes(i.id) && (!slotName || (['top', 'mid'].includes(slotName) ? ['top', 'mid'].includes(C.slot(i)) : C.slot(i) === slotName)));
  open('swap', title, `${cur ? `<div class="row wrap"><button class="pill" data-act="swapOut">Убрать из образа</button><button class="pill" data-act="item" data-id="${cur}">Открыть вещь</button></div>` : ''}${list.length ? `<div class="grid">${list.map((i) => `<button class="thing" data-act="swapIn" data-id="${i.id}">${img(i)}<b>${esc(i.name)}</b>${i.wash ? '<span>в стирке</span>' : ''}</button>`).join('')}</div>` : '<p>Других вещей для этого места пока нет.</p>'}`);
  sheet.cur = cur;
}
/** Меняет вещь в образе. Если место занято другой вещью, та уходит. */
function put(ids, cur, add) {
  let r = ids.filter((id) => id !== cur);
  if (add) { const s = C.slot(byId(add)); if (s !== 'other') r = r.filter((id) => C.slot(byId(id)) !== s); r.push(add); }
  return r;
}
let cityFor = null;
function citySheet(to) {
  cityFor = to;
  open('city', 'Город', `<label class="f">Название<input type="search" id="cityq" autocomplete="off" enterkeyhint="search" placeholder="Например, Стамбул"></label><div id="cities"></div><p style="font-size:15px">Название и координаты города уходят в погодный сервис Open-Meteo. Больше ничего.</p>`);
  $('#cityq').focus();
}
let ct, found = [];
function searchCity(q) {
  clearTimeout(ct);
  if (q.trim().length < 2) return;
  ct = setTimeout(async () => {
    const box = $('#cities');
    try {
      const r = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=6&language=ru`);
      if (!box?.isConnected || $('#cityq').value !== q) return;
      found = r.results ?? [];
      box.innerHTML = found.length ? found.map((c, n) => `<button class="check" data-act="cityPick" data-v="${n}"><span><b>${esc(c.name)}</b> ${esc([c.admin1, c.country].filter(Boolean).join(', '))}</span></button>`).join('') : '<p>Такого города не нашлось.</p>';
    } catch { if (box?.isConnected) box.innerHTML = '<p>Нет связи. Проверьте интернет и попробуйте ещё раз.</p>'; }
  }, 350);
}
function settings() {
  const s = state.settings, old = state.items.length && (!s.lastBackup || C.diffDays(s.lastBackup, today()) >= 30);
  open('settings', 'Настройки', `<h3>Город для погоды</h3><button class="pill" data-act="city">${s.city ? esc(s.city.name) : 'Выбрать город'}</button>
<h3>Валюта</h3><div class="row">${['₺', '₽', '$'].map((c) => `<button class="pill" aria-pressed="${s.cur === c}" data-act="cur" data-v="${c}">${c}</button>`).join('')}</div>
<h3>Копия</h3><p>${old ? '<b>Пора сохранить копию.</b> ' : ''}Гардероб хранится только на этом телефоне. Чтобы одеть манекен, фото вещей уходят в сервис Cloudflare, по его правилам там они не хранятся. ${s.lastBackup ? `Последняя копия: ${human(s.lastBackup)}.` : 'Копии пока нет.'}</p>
<div class="row wrap"><button class="pill" data-act="backup">Подготовить копию</button><button class="pill" data-act="restore">Восстановить из копии</button></div><h3>Память</h3><p id="mem">Фото лежат внутри приложения и не попадают в галерею.</p><p style="font-size:15px">Версия ${C.VERSION}</p>`);
  store.size().then((n) => { const m = $('#mem'); if (m) m.textContent += ` Сейчас они занимают ${n < 1e5 ? 'меньше 0,1' : (n / 1e6).toFixed(1).replace('.', ',')} МБ.`; }).catch(() => {});
}

/* ---- нажатия ---- */
let onFile = null, swapCtx = null, copyFile = null;
const curItem = () => byId(sheet?.id);
const curTrip = () => state.trips.find((x) => x.id === trip);
const arm = (b, text) => { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.textContent = text; return false; };
async function setItem(patch) {
  const i = curItem(), auto = i.name === 'Новая вещь' || i.name === C.autoName(i.type, i.color);
  Object.assign(i, patch);
  if (auto && !('name' in patch)) i.name = C.autoName(i.type, i.color);
  await commit(); openItem(i.id);
}
const A = {
  tab(b) { tab = b.dataset.v; trip = null; note = ''; render(); scrollTo(0, 0); },
  mode(b) { onMe = b.dataset.v === '1'; localStorage.onMe = onMe ? '1' : '0'; render(); },
  sort() { sorted = []; sortNext(); },
  async sortAs(b) { const i = byId(sortAt), type = b.dataset.v; Object.assign(i, { type, warm: C.TYPES[type][2], name: C.autoName(type, i.color), rain: ['boots', 'coat'].includes(type) }); await commit(); sorted = [...sorted.filter((x) => x !== i.id), i.id]; look = null; sortNext(); },
  async sortBack() { const i = byId(sorted.pop()); if (i) { i.type = null; i.name = 'Новая вещь'; await commit(); } sortNext(i?.id); },
  async sortDrop(b) { if (!arm(b, 'Точно удалить?')) return; const id = sortAt; state.items = state.items.filter((i) => i.id !== id); await commit({ [id]: null, [`${id}:o`]: null }); sortNext(); },
  showLook() { tab = 'today'; look = null; closeDlg(); scrollTo(0, 0); },
  close: closeDlg, settings, city: () => citySheet('home'),
  add() { onFile = null; $('#pickMany').click(); },
  async wear() { const ids = currentLook(); state.wears.push({ date: today(), ids: [...ids] }); await commit(); toast('Записано. Хорошего дня!'); render(); },
  async unwear() { const w = worn(); state.wears = state.wears.filter((x) => x !== w); await commit(); look = null; currentLook(); look.ids = w.ids; render(); },
  next() { currentLook(); if (look.all.length < 2) return toast('Других вариантов пока нет. Добавьте ещё вещей.'); lookNo = (lookNo + 1) % look.all.length; look.ids = [...look.all[lookNo].ids]; render(); },
  async like() { const ids = currentLook(), k = C.key(ids), had = state.looks.some((l) => C.key(l.ids) === k); state.looks = had ? state.looks.filter((l) => C.key(l.ids) !== k) : [...state.looks, { id: uid(), ids: [...ids] }]; await commit(); render(); toast(had ? 'Образ убран' : 'Образ сохранён в гардеробе'); },
  swap(b) { if (worn()) return openItem(b.dataset.id); swapCtx = { get: currentLook, set: (v) => { look.ids = v; } }; const i = byId(b.dataset.id); swapSheet(i.name, i.id, currentLook(), C.slot(i)); },
  addTo() { swapCtx = { get: currentLook, set: (v) => { look.ids = v; } }; swapSheet('Добавить в образ', null, currentLook(), null); },
  swapTrip(b) { const d = curTrip().plan[+b.dataset.n], i = byId(b.dataset.id); swapCtx = { get: () => d.ids, set: (v) => { d.ids = v; } }; swapSheet(i.name, i.id, d.ids, C.slot(i)); },
  async swapIn(b) { swapCtx.set(put(swapCtx.get(), sheet.cur, b.dataset.id)); await commit(); closeDlg(); },
  async swapOut() { swapCtx.set(put(swapCtx.get(), sheet.cur, null)); await commit(); closeDlg(); },
  grid(b) { grid = !!b.dataset.v; render(); scrollTo(0, 0); }, rail(b) { hangGroup = b.dataset.v; hangAt = null; render(); }, hangInfo() { if (hangAt) { openItem(hangAt); dlg.scrollTop = 0; } },
  hang(b) {
    const id = b.dataset.id;
    if (!Rack.tap(id)) return;
    if (worn()) return toast('Сегодняшний образ уже записан. Сначала отмените его на экране «Сегодня».', 5000);
    const im = b.querySelector('img'), q = im.getBoundingClientRect(), k = Math.min(q.width / im.naturalWidth, q.height / im.naturalHeight) || 0, w = im.naturalWidth * k, h = im.naturalHeight * k;
    const from = k && { left: q.left + (q.width - w) / 2, top: C.slot(byId(id)) === 'shoes' ? q.bottom - h : q.top, width: w, height: h };
    currentLook(); look.ids = C.wear(state, look.ids, id);
    tab = 'today'; onMe = asPhoto = true; localStorage.onMe = '1'; note = byId(id).name; failedLook = null;
    render(); scrollTo(0, 0); clearTimeout(dressT);
    fly(id, from, im.src).then(() => dressSoon(150));
  },
  part(b) { part = b.dataset.v; render(); }, filter(b) { filter = b.dataset.v; const x = $('.scroll')?.scrollLeft; render(); $('.scroll').scrollLeft = x; },
  useLook(b) { const l = state.looks.find((x) => x.id === b.dataset.id); if (worn()) return toast('Сегодняшний образ уже записан. Сначала отмените его.'); currentLook(); look.ids = [...l.ids]; tab = 'today'; render(); scrollTo(0, 0); },
  async dropLook(b) { state.looks = state.looks.filter((x) => x.id !== b.dataset.id); await commit(); render(); },
  item(b) { openItem(b.dataset.id); dlg.scrollTop = 0; },
  setType: (b) => setItem({ type: b.dataset.v, warm: C.TYPES[b.dataset.v][2] }), setColor: (b) => setItem({ color: b.dataset.v, sure: true }), setWarm: (b) => setItem({ warm: +b.dataset.v }),
  rain: () => setItem({ rain: !curItem().rain }), wash: () => setItem({ wash: !curItem().wash }),
  backPhoto() {
    const id = sheet.id;
    onFile = async (f) => { const i = byId(id), b = await jpeg(draw(await decode(f), 900), 0.88); if (!i) return; i.back = true; await commit({ [`${id}:b`]: b }); opened.add('back'); openItem(id); toast('Фото сзади добавлено'); };
    $('#pick').click();
  },
  async backDrop() { const i = curItem(); i.back = false; await commit({ [`${i.id}:b`]: null }); openItem(i.id); },
  orig() { showOrig = !showOrig; erasing = null; openItem(sheet.id); },
  async erase() { erasing = erasing ? null : { before: await store.pic(sheet.id) }; openItem(sheet.id); },
  async eraseUndo() { await commit({ [sheet.id]: erasing.before }); openItem(sheet.id); },
  async del(b) {
    if (!arm(b, 'Точно удалить? Вернуть нельзя')) return;
    await drop([sheet.id]); closeDlg();
  },
  auto() { auto(); }, again() { auto(retry); }, dressNow() { failedLook = null; if (stopDay === utc()) return toast(LIMIT); return dress([...currentLook()]); },
  spin() { const ids = [...currentLook()], k = lookKey(ids); missingSides(k).length ? shootSides(ids, 1) : turnTo(k, face + 1, 1); },
  menu: menuSheet,
  m(b) { const v = b.dataset.v; if (['addTo', 'settings'].includes(v)) return A[v](b); closeDlg(); return A[v](b); },
  flat() { onMe = false; localStorage.onMe = '0'; render(); },
  toRack(b) { const s = b.dataset.s, on = things(currentLook()), i = on.find((x) => (s === 'up' ? ['outer', 'mid', 'top'].includes(C.slot(x)) : C.slot(x) === s)); if (i) { hangGroup = C.group(i); hangAt = i.id; } tab = 'closet'; part = 'things'; grid = false; render(); scrollTo(0, 0); },
  async tuck(b) {
    const ids = [...currentLook()], k = C.key(ids), on = b.dataset.v === '1', had = shots.has(lookKey(ids));
    if (busy || on === tucked(ids)) return;
    state.tuck = on ? [...(state.tuck ?? []), k] : state.tuck.filter((x) => x !== k);
    await commit(); render();
    // фото было, а такого варианта ещё нет или он снят старым способом (верх мог оказаться заправленным): делаем сразу
    if (had && (!shots.has(lookKey(ids)) || (!on && !state.hem?.includes(k))) && stopDay !== utc()) await dress(ids);
  },
  redo() { auto({ items: [curItem()], back: sheet.id }); },
  byHand() { if (rawItems().length) gemAll(); else looksGem(); dlg.scrollTop = 0; },
  shoot(b) { if (b.dataset.one) lookSheet(); else looksGem(); dlg.scrollTop = 0; },
  gOne() { lookSheet(); dlg.scrollTop = 0; },
  gStart() { gemAll(); dlg.scrollTop = 0; },
  gShow() { tab = 'today'; onMe = asPhoto = true; localStorage.onMe = '1'; closeDlg(); scrollTo(0, 0); },
  gKeep(b) { const x = ready.at[+b.dataset.n]; x.ok = !x.ok; b.setAttribute('aria-pressed', x.ok); b.textContent = `${x.i.name}: ${x.ok ? 'похоже ✓' : 'сделать заново'}`; },
  async gAllYes(b) {
    b.disabled = true;
    const pics = {}, { at } = ready, ids = ready.b.items.map((i) => i.id), k = lookKey(ids);
    for (const x of at) if (x.ok) { Object.assign(x.i, { cut: true, pretty: true, skip: false }); pics[x.i.id] = x.blob; }
    if (ready.look && at.every((x) => x.ok)) { pics[k] = ready.look; shots.add(k); currentLook(); if (!worn()) look.ids = ids; onMe = asPhoto = true; localStorage.onMe = '1'; }
    await commit(pics); render(); gemAll(); dlg.scrollTop = 0; toast('Сохранено');
  },
  gAllNo() { gemAll({ batch: ready.b, fix: true }); dlg.scrollTop = 0; },
  async gLooksYes(b) {
    b.disabled = true;
    const pics = {}; ready.sets.forEach((ids, n) => { const k = lookKey(ids); if (pics[k]) return; pics[k] = ready.r[n]; shots.add(k); });
    await commit(pics); onMe = asPhoto = true; localStorage.onMe = '1'; closeDlg(); toast('Готово. Листайте стрелками.');
  },
  gLooksNo() { looksGem({ sets: ready.sets, fix: true }); dlg.scrollTop = 0; },
  gSolo() { gemItem(sheet.id, { solo: true }); dlg.scrollTop = 0; },
  gLook() { tab = 'today'; onMe = true; localStorage.onMe = '1'; if (!worn()) look = null; lookSheet(); dlg.scrollTop = 0; },
  gFix() { const fix = !gem.fix; if (gem.all) gemAll({ batch: gem.all, fix }); else if (gem.looks) looksGem({ sets: gem.looks, fix }); else if (gem.look) lookSheet({ fix }); else gemItem(gem.id, { solo: gem.solo, fix }); dlg.scrollTop = 0; },
  gNo() { gemItem(ready.id, { solo: gem.solo, fix: true }); dlg.scrollTop = 0; },
  async gYes() {
    const { id, p } = ready, i = byId(id), solo = gem.solo;
    Object.assign(i, { cut: true, pretty: true, skip: false });
    await commit({ [id]: p.blob });
    if (solo) openItem(id); else gemAll();
    dlg.scrollTop = 0; toast('Картинка сохранена');
  },
  async gSkip() { byId(gem.id).skip = true; await commit(); gemAll(); dlg.scrollTop = 0; },
  asPhoto() { asPhoto = !asPhoto; render(); },
  step(b) {
    const was = currentLook(); look.ids = C.step(state, was, b.dataset.s, +b.dataset.d);
    note = byId(look.ids.find((id) => !was.includes(id)))?.name ?? 'Без куртки'; render();
  },
  async gCopy(b) {
    if (!job) return;
    if (await copyText(job.prompt)) { b.textContent = 'Скопировано ✓'; return toast('Запрос скопирован. Вставьте его в Gemini.'); }
    b.outerHTML = `<textarea class="ptext" readonly rows="6">${esc(job.prompt)}</textarea><p style="margin-top:6px">Нажмите на текст и держите, затем «Выбрать все» и «Скопировать».</p>`;
  },
  async gShare() { if (job && (await store.give(job.file)) === 'saved') toast('Фото сохранено в загрузки. Откройте Gemini и добавьте его.'); },
  gPick() { if (!job) return; const j = job; onFile = (f) => { toast('Обрабатываю картинку'); return j.done(f); }; $('#pick').click(); },
  async gPaste() {
    if (!job) return; const j = job;
    try {
      for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => x.startsWith('image/')); if (t) return await j.done(await it.getType(t)); }
      toast('Картинки в буфере нет. Скопируйте её в Gemini.');
    } catch { toast('Не получилось вставить. Выберите картинку из Фото.'); }
  },
  trip(b) { trip = b.dataset.id || null; render(); scrollTo(0, 0); }, newTrip() { draft = null; tripForm(); }, tripCity: () => citySheet('trip'),
  tripDays(b) { draft.days = Math.min(14, Math.max(1, draft.days + +b.dataset.v)); tripForm(); }, tripFeel(b) { draft.feel = +b.dataset.v; tripForm(); },
  async tripGo(b) { b.disabled = true; b.textContent = 'Подбираю'; const t = { id: uid(), ...draft, packed: [], plan: [] }; await buildTrip(t); state.trips.push(t); await commit(); trip = t.id; draft = null; closeDlg(); scrollTo(0, 0); },
  async replan(b) { b.disabled = true; const t = curTrip(); await buildTrip(t); const all = t.plan.flatMap((d) => d.ids); t.packed = t.packed.filter((p) => all.includes(p)); await commit(); render(); toast('Образы подобраны заново'); },
  async pack(b) { const t = curTrip(), id = b.dataset.id; t.packed = t.packed.includes(id) ? t.packed.filter((x) => x !== id) : [...t.packed, id]; await commit(); render(); },
  async delTrip(b) { if (!arm(b, 'Точно удалить поездку?')) return; state.trips = state.trips.filter((x) => x.id !== trip); trip = null; await commit(); render(); },
  newWish() { wd = null; wishForm(); }, wType(b) { wd.type = b.dataset.v; wishForm(); }, wColor(b) { wd.color = b.dataset.v; wishForm(); },
  wishPhoto() { onFile = async (f) => { const p = await prepare(f); if (!wd) return; if (wd.url) URL.revokeObjectURL(wd.url); Object.assign(wd, { p, color: p.color, url: URL.createObjectURL(p.blob) }); wishForm(); }; $('#pick').click(); },
  async wishGo() { const id = uid(), { p } = wd; state.wishes.unshift({ id, name: C.autoName(wd.type, wd.color), type: wd.type, color: wd.color, price: wd.price, added: today(), until: null, cut: !!p?.cut, pic: !!p }); await commit(p ? { [id]: p.blob, [`${id}:o`]: p.original } : null); openWish(id); },
  wish: (b) => openWish(b.dataset.id),
  async wishWait() { state.wishes.find((x) => x.id === sheet.id).until = C.addDays(today(), 7); await commit(); closeDlg(); toast('Напоминание появится в списке покупок через 7 дней'); },
  async wishBought() {
    const w = state.wishes.find((x) => x.id === sheet.id);
    if (!w.pic) { onFile = async (f) => { const p = await prepare(f); await own(w, { cut: p.cut }, { [w.id]: p.blob, [`${w.id}:o`]: p.original }); }; toast('Выберите фото вещи'); return $('#pick').click(); }
    await own(w, { cut: w.cut }, null);
  },
  async wishDel() { const id = sheet.id; state.wishes = state.wishes.filter((x) => x.id !== id); await commit({ [id]: null, [`${id}:o`]: null }); closeDlg(); },
  async cityPick(b) {
    const c = found[+b.dataset.v], v = { name: c.name, lat: c.latitude, lon: c.longitude };
    if (cityFor === 'trip') { draft.city = v; return tripForm(); }
    state.settings.city = v; state.weather = null; look = null; await commit(); closeDlg(); refreshWeather(true);
  },
  async cur(b) { state.settings.cur = b.dataset.v; await commit(); settings(); },
  async backup(b) {
    if (copyFile) { const r = await store.give(copyFile); if (r !== 'cancel') { copyFile = null; state.settings.lastBackup = today(); await commit(); settings(); toast('Копия готова'); } return; }
    b.disabled = true; b.textContent = 'Собираю'; copyFile = await store.makeBackup(state); b.disabled = false; b.textContent = 'Сохранить копию';
  },
  restore(b) { if (state.items.length && !arm(b, 'Заменить всё, что есть сейчас?')) return; $('#pickCopy').click(); },
};
/** Удаляет вещи вместе с их картинками и снимками образов. */
async function drop(ids) {
  const pics = Object.fromEntries(ids.flatMap((id) => [[id, null], [`${id}:o`, null], [`${id}:b`, null]]));
  for (const k of shots) if (ids.some((id) => k.slice(5).split('+').includes(id))) { pics[k] = null; shots.delete(k); }
  C.without(state, ids); look = null;
  await commit(pics);
}
async function own(w, extra, pics) {
  state.wishes = state.wishes.filter((x) => x.id !== w.id);
  state.items.push({ id: w.id, name: w.name, type: w.type, color: w.color, price: w.price, added: today(), warm: C.TYPES[w.type][2], rain: false, wash: false, pretty: false, ...extra });
  await commit(pics); look = null; tab = 'closet'; render(); openItem(w.id);
}
document.addEventListener('click', async (e) => {
  if (erasing && e.target.matches('.edit')) return eraseTap(e);
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  try { await A[b.dataset.act](b); } catch (err) { console.error(err); }
});
async function eraseTap(e) {
  const el = e.target, id = sheet.id, r = el.getBoundingClientRect(), k = Math.min(r.width / el.naturalWidth, r.height / el.naturalHeight);
  const x = (e.clientX - r.left - (r.width - el.naturalWidth * k) / 2) / k, y = (e.clientY - r.top - (r.height - el.naturalHeight * k) / 2) / k;
  if (x < 0 || y < 0 || x >= el.naturalWidth || y >= el.naturalHeight) return;
  const c = draw(el, 640);
  if (!eraseAt(c, (x * c.width) / el.naturalWidth, (y * c.height) / el.naturalHeight)) return;
  await commit({ [id]: await toBlob(trim(c), 'image/png') });
  openItem(id);
}
document.addEventListener('input', (e) => { if (e.target.id === 'cityq') searchCity(e.target.value); });
document.addEventListener('change', async (e) => {
  const t = e.target, v = t.value.trim();
  if (t.dataset.set === 'name') { const i = curItem(); i.name = v || C.autoName(i.type, i.color); await commit(); $('#dt').textContent = i.name; }
  if (t.dataset.set === 'price') { curItem().price = v && +v >= 0 ? +v : null; await commit(); }
  if (t.dataset.draft === 'start' && v) { draft.start = v; tripForm(); }
  if (t.dataset.wish === 'price') wd.price = v && +v >= 0 ? +v : null;
  if (t.type !== 'file' || !t.files.length) return;
  const files = [...t.files]; t.value = '';
  try {
    if (t.id === 'pickMany') await addFiles(files);
    else if (t.id === 'pickCopy') { const c = await store.readBackup(files[0]); await store.restore(c.state, c.pics); location.reload(); }
    else await onFile?.(files[0]);
  } catch (err) { toast(err.message); }
});

/* ---- экран ---- */
function render() {
  page.innerHTML = { today: viewToday, closet: viewCloset, trips: viewTrips, buy: viewBuy }[tab]();
  $('#tabs').innerHTML = [['today', 'Сегодня'], ['closet', 'Гардероб'], ['trips', 'Поездки'], ['buy', 'Покупки']].map(([k, l]) => `<button data-act="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  $('meta[name=theme-color]').content = getComputedStyle(document.body).getPropertyValue('--bg').trim();
  hydrate(page); startRack(); dressSoon();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state) { if (!dlg.open && tab === 'today' && look?.day !== today()) render(); refreshWeather(); } });
(async () => {
  try { state = (await store.load()) ?? C.blank(); } catch { page.innerHTML = '<h1>Не получилось открыть гардероб</h1><p style="margin-top:12px">Закройте приложение и откройте снова. В приватном режиме оно не работает.</p>'; return; }
  try {
    for (const k of await store.picKeys()) if (k.startsWith('look:')) shots.add(k); else if (k.startsWith('side:')) sides.add(k);
    onMe = localStorage.onMe !== '0';
    const demo = state.items.map((i) => i.id).filter(C.isDemo);
    if (demo.length) await drop(demo);
  } catch (e) { console.error(e); }
  render(); refreshWeather();
  store.dropOld().catch(() => {});
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

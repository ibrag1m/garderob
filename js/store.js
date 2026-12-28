// Всё лежит в IndexedDB на телефоне: state одним объектом, картинки отдельно.
import { sanitize, iso } from './core.js';

let dbp;
const open = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('garderob', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('img'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
}));
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(stores, mode), r = fn(t);
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export async function load() { const s = await tx('kv', 'readonly', (t) => t.objectStore('kv').get('state')); return s ? { ...sanitize(s), weather: s.weather ?? null } : null; }
export const save = (state) => tx('kv', 'readwrite', (t) => t.objectStore('kv').put(state, 'state'));
/** Состояние и картинки пишутся вместе: либо всё, либо ничего. pics: { ключ: Blob | null } */
export const saveWith = (state, pics) => tx(['kv', 'img'], 'readwrite', (t) => {
  for (const [k, b] of Object.entries(pics)) b ? t.objectStore('img').put(b, k) : t.objectStore('img').delete(k);
  return t.objectStore('kv').put(state, 'state');
});
export const pic = (k) => tx('img', 'readonly', (t) => t.objectStore('img').get(k));
/** Сколько места занимают все фото, в байтах. */
export async function size() { const l = await tx('img', 'readonly', (t) => t.objectStore('img').getAll()); return l.reduce((n, b) => n + (b?.size ?? 0), 0); }
export const picKeys = () => tx('img', 'readonly', (t) => t.objectStore('img').getAllKeys());

const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
export async function makeBackup(state) {
  const parts = [`{"app":"garderob","state":${JSON.stringify({ ...state, weather: null })},"pics":{`];
  let first = true;
  for (const k of await picKeys()) {
    if (k.startsWith('side:')) continue; // стороны легко снять заново, копию не раздуваем
    const b = await pic(k);
    if (!b) continue;
    parts.push(`${first ? '' : ','}${JSON.stringify(k)}:"${await b64(b)}"`);
    first = false;
  }
  parts.push('}}');
  return new File(parts, `garderob-${iso(new Date())}.json`, { type: 'application/json' });
}
export async function readBackup(file) {
  let raw;
  try { raw = JSON.parse(await file.text()); } catch { throw new Error('Файл повреждён или это не копия гардероба.'); }
  if (raw?.app !== 'garderob') throw new Error('Это не копия гардероба.');
  const state = sanitize(raw.state), pics = {};
  for (const [k, v] of Object.entries(raw.pics ?? {})) {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(v);
    if (!m) continue;
    const bin = atob(m[2]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    pics[k] = new Blob([u], { type: m[1] });
  }
  return { state, pics };
}
export const restore = (state, pics) => tx(['kv', 'img'], 'readwrite', (t) => {
  t.objectStore('img').clear();
  for (const [k, b] of Object.entries(pics)) t.objectStore('img').put(b, k);
  return t.objectStore('kv').put(state, 'state');
});

/** Поделиться файлом. Где это нельзя, файл скачивается. Возвращает 'shared' | 'saved' | 'cancel'. */
export async function give(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'saved';
}

/** Своё фото и примерки больше не используются: не держим их на телефоне. */
export async function dropOld() {
  const old = (await picKeys()).filter((k) => k === 'me' || k.startsWith('try:'));
  if (old.length) await tx('img', 'readwrite', (t) => { for (const k of old) t.objectStore('img').delete(k); });
}

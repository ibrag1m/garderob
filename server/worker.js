// Без ключей: доступ к модели даёт сам Cloudflare. Текст запроса собирается только здесь, снаружи приходят лишь тип, цвет и фото.
const SITE = 'https://ibrag1m.github.io', MODEL = '@cf/black-forest-labs/flux-2-klein-4b', MAX = 600_000;
const TYPE = {
  tee: 't-shirt', shirt: 'shirt', sweater: 'sweater', hoodie: 'hoodie', jacket: 'jacket', coat: 'coat', pants: 'trousers', jeans: 'jeans', shorts: 'shorts',
  sneakers: 'sneakers', boots: 'boots', sandals: 'sandals', hat: 'hat', scarf: 'scarf', bag: 'bag', other: 'item',
};
const COLOR = {
  black: 'black', white: 'white', gray: 'grey', beige: 'beige', brown: 'brown', navy: 'dark navy', blue: 'blue', sky: 'light blue', green: 'green', khaki: 'khaki green',
  red: 'red', wine: 'burgundy', orange: 'orange', yellow: 'yellow', pink: 'pink', purple: 'purple',
};
const OUTER = ['jacket', 'coat'], UPPER = ['tee', 'shirt', 'sweater', 'hoodie'], LOWER = ['pants', 'jeans', 'shorts'];
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

const VIEW = {
  l: 'in exact side profile: its body, head and shoes are turned 90 degrees and point to the left edge of the picture, the camera sees only its left side and left arm',
  r: 'in exact side profile: its body, head and shoes are turned 90 degrees and point to the right edge of the picture, the camera sees only its right side and right arm',
  b: 'from directly behind: we see the smooth back of the head, the back of the clothes and the heels of the shoes, no front details',
};
/** things: [{ type, color?, img }], img: номер картинки. Возвращает текст или null, если описание неверное. */
export function promptOf(mode, things, tuck = false, view = '') {
  if (!Array.isArray(things) || !things.length || things.length > 9) return null;
  if (!things.every((t) => has(TYPE, t?.type) && (t.color == null || has(COLOR, t.color)) && Number.isInteger(t.img) && t.img >= 1 && t.img <= 4)) return null;
  const name = (t) => `${t.color ? `${COLOR[t.color]} ` : ''}${TYPE[t.type]}`;
  if (mode === 'item') {
    const n = name(things[0]);
    return `Remove the background from image 1. Show only the ${n}, front view, straightened and centred, whole item visible, on a pure white background. Keep the same ${n}: same fabric, same print, same shape${['tee', 'sweater'].includes(things[0].type) ? ', same simple neckline, same plain edges' : ''}. Nothing added: only what is visible in the photo.`;
  }
  if (mode === 'turn') { // image 1: готовое фото образа спереди, дальше фото вещей сзади, если они есть
    if (!has(VIEW, view)) return null;
    const backs = things.filter((t) => t.img > 1), wear = things.map(name).join(', ');
    return `Show the same white plastic mannequin from image 1 ${VIEW[view]}. It wears exactly the same clothes as in image 1: ${wear}, same fabrics, same colours, same lengths${tuck ? ', the top stays tucked into the waistband all around' : ''}.${backs.map((t) => ` Image ${t.img} is a photo of the back of the ${name(t)}: copy the back of the ${TYPE[t.type]} from image ${t.img} exactly, with its print, text, seams and details in the same place and size, ignore the background of image ${t.img}.`).join('')} Smooth egg-shaped head without a face, ears or hair, white plastic hands, arms hanging down. Same scale, same full-body framing from head to shoes, same light and same plain blue-grey studio background as in image 1. Nothing added. Photorealistic studio photo of a shop mannequin.`;
  }
  if (mode !== 'look') return null;
  const under = things.some((t) => UPPER.includes(t.type));
  const up = things.find((t) => ['sweater', 'hoodie'].includes(t.type)) ?? things.find((t) => UPPER.includes(t.type)), low = things.find((t) => LOWER.includes(t.type));
  const on = (t) => `the ${name(t)} from image ${t.img}`, both = up && low, rest = things.filter((t) => !both || (t !== up && t !== low));
  const list = [
    ...(both ? [tuck ? `${on(up)} fully tucked into the high waistband of ${on(low)}` : `${on(up)} untucked, over ${on(low)}`] : []),
    ...rest.map((t) => `${on(t)}${OUTER.includes(t.type) ? (under ? ' worn open over the top' : ' zipped closed') : ''}`),
  ];
  const same = both && !tuck && up.img === low.img; // верх уже лежит поверх низа на одной картинке: так модель не рисует пояс сверху
  if (same) list[0] = `the ${name(up)} and ${name(low)} from image ${up.img}, layered exactly as in image ${up.img}`;
  const all = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0], u = both && TYPE[up.type], l = both && TYPE[low.type];
  const hem = !both ? '' : tuck
    ? ` The ${u} goes inside the ${l} all the way around the waist, the ${u} hem is not visible. The entire ${l} waistband with its ${low.type === 'pants' ? 'drawstring or button' : 'button'} is visible on top of the ${u}, in a straight horizontal line at the waist.`
    : same ? ` The ${u} is worn loose and untucked: its whole hem hangs outside over the ${l} at hip level, one unbroken hem line from side to side, as in image ${up.img}.`
    : ` The ${u} is long: it falls straight down past the waist to the hips, its full even hem lies outside on top of the ${l}. The waistband is completely covered by the ${u}.`;
  return `Dress the white plastic mannequin from image 1. It is wearing ${all}.${hem} Keep the mannequin from image 1 unchanged: smooth white egg-shaped head without a face, white plastic hands, same pose, same full-body framing from head to feet, same light and blue-grey studio background. Copy each garment exactly as in its image, nothing added. Realistic fabric drape, natural folds and shadows. Photorealistic studio photo of a shop mannequin.`;
}

export default {
  async fetch(req, env) {
    const cors = { 'access-control-allow-origin': env.SITE ?? SITE, vary: 'origin' };
    const no = (status, code) => Response.json({ error: code }, { status, headers: cors });
    if (req.headers.get('origin') !== cors['access-control-allow-origin']) return no(403, 'origin');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST' } });
    if (req.method !== 'POST') return no(405, 'method');
    if (+(req.headers.get('content-length') ?? Infinity) > MAX * 4 + 10_000) return no(413, 'size');
    if (env.LIMIT && !(await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') ?? 'x' })).success) return no(429, 'busy');
    let mode, prompt, pics, seed;
    try {
      const f = await req.formData();
      mode = f.get('mode'); prompt = promptOf(mode, JSON.parse(f.get('things')), f.get('tuck') === '1', f.get('view') ?? '');
      pics = f.getAll('pic'); seed = Math.abs(parseInt(f.get('seed'), 10)) % 1e9 || 1;
    } catch { return no(400, 'form'); }
    if (!prompt || !pics.length || pics.length > 4 || pics.some((p) => typeof p === 'string' || p.type !== 'image/jpeg' || p.size > MAX)) return no(400, 'form');
    const out = new FormData();
    out.append('prompt', prompt); out.append('seed', String(seed));
    pics.forEach((p, i) => out.append(`input_image_${i}`, p, `${i}.jpg`));
    out.append('width', mode === 'item' ? '768' : '720'); out.append('height', mode === 'item' ? '768' : '1280');
    const body = new Response(out);
    try {
      const r = await env.AI.run(MODEL, { multipart: { body: body.body, contentType: body.headers.get('content-type') } });
      const b = Uint8Array.from(atob(r.image), (c) => c.charCodeAt(0));
      return new Response(b, { headers: { ...cors, 'content-type': b[0] === 0x89 ? 'image/png' : 'image/jpeg', 'cache-control': 'no-store' } });
    } catch (e) {
      const m = String(e?.message ?? e);
      return /neuron|4006|daily|allocation/i.test(m) ? no(429, 'limit') : no(502, 'model');
    }
  },
};

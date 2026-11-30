// Shared board logic: used by the panel and the background (right-click Reroll)
import { diePng, THEMES } from './dice-art.js?v=5';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const modStr = (m) => (m > 0 ? `+${m}` : m < 0 ? `${m}` : '');
export const label = (s) => `${s.count}d${s.sides}${modStr(s.mod)}`;
export const variantOf = (s, v) => (s === 20 && v === 20 ? 'crit' : s === 20 && v === 1 ? 'fail' : '');

export function rand(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return (buf[0] % n) + 1;
}

let me = '';
export async function whoAmI() {
  if (me) return me;
  try { me = ((await miro.board.getUserInfo()).name || '').split(' ')[0]; } catch {}
  return me;
}

export async function makeDie(s, value, x, y, w, rotation, th) {
  try {
    const url = await diePng(s, value, variantOf(s, value), th);
    return await miro.board.createImage({ url, x, y, width: w, rotation });
  } catch (e) {
    console.warn('image failed, using shape', e);
    return await miro.board.createShape({
      shape: 'circle', x, y, width: w, height: w,
      content: value == null ? '' : `<p><strong>${value}</strong></p>`,
      style: { fillColor: THEMES[th][s], color: '#ffffff', fontSize: Math.round(w / 3), textAlign: 'center', textAlignVertical: 'middle', borderColor: '#1a1a1a', borderWidth: 4 },
    });
  }
}

// Spin dice on the board until isDone() is true (or maxFrames)
export async function tumble(items, isDone, maxFrames = 80) {
  let f = 0;
  while (!isDone() && f < maxFrames) {
    for (const it of items) it.rotation = ((it.rotation || 0) + 35 + Math.random() * 60) % 360;
    try { await Promise.all(items.map((it) => it.sync())); } catch {}
    if (isDone()) break;
    await sleep(90);
    f++;
  }
}

const labelStyle = (th, fontSize) => th === 'kawaii'
  ? { color: '#c2457f', fillColor: '#fff0f6', fillOpacity: 0.95, fontSize, textAlign: 'center', fontFamily: 'fredoka_one' }
  : { color: '#ffffff', fillColor: '#1e1a29', fillOpacity: 0.92, fontSize, textAlign: 'center', fontFamily: 'titan_one' };

export function labelHtml(meta, values, who) {
  const total = values.reduce((a, b) => a + b, 0) + meta.mod;
  const detail = values.length > 1 || meta.mod ? ` (${values.join('+')}${modStr(meta.mod)})` : '';
  const heart = meta.theme === 'kawaii' ? ' ♡' : '';
  return { html: `<p><strong>${total}</strong>${heart} · ${label(meta)}${detail}${who ? ' · ' + who : ''}</p>`, total };
}

export async function makeLabel(text, x, y, w, fontSize, meta) {
  const base = { content: text, x, y, width: w, style: labelStyle(meta.theme, fontSize) };
  let t;
  try { t = await miro.board.createText(base); }
  catch { delete base.style.fontFamily; t = await miro.board.createText(base); }
  await t.setMetadata('dicelabel', meta);
  return t;
}

export async function diceOfRoll(rollId) {
  const items = await miro.board.get({ type: ['image', 'shape'] });
  const metas = await Promise.all(items.map((it) => it.getMetadata('dice').catch(() => null)));
  return items.map((it, i) => ({ it, m: metas[i] })).filter((d) => d.m && d.m.rollId === rollId);
}

// Which dice do these selected items mean? (a label means its whole roll)
export async function findTargets(items) {
  const targets = new Map();
  for (const it of items) {
    const m = await it.getMetadata('dice').catch(() => null);
    if (m && m.sides) { targets.set(it.id, { it, m }); continue; }
    const lm = await it.getMetadata('dicelabel').catch(() => null);
    if (lm && lm.rollId) for (const d of await diceOfRoll(lm.rollId)) targets.set(d.it.id, d);
  }
  return [...targets.values()];
}

// Reroll dice on the board. getValues(list of sides) -> values.
// onValues(list, values, who) is called as soon as results are known.
export async function reroll(list, getValues, { onValues, spinWhile = true } = {}) {
  const who = await whoAmI();
  let done = false;
  const rolling = getValues(list.map((d) => d.m.sides));
  rolling.finally(() => { done = true; });
  const spin = tumble(list.map((d) => d.it), () => done, spinWhile ? 80 : 6);
  const values = await rolling;
  if (!spinWhile) await spin;
  done = true;
  onValues && onValues(list, values, who);
  await spin;

  const rollIds = new Set();
  await Promise.all(list.map(async ({ it, m }, i) => {
    const d = await makeDie(m.sides, values[i], it.x, it.y, it.width, Math.random() * 20 - 10, m.theme || 'fantasy');
    await d.setMetadata('dice', { ...m, value: values[i] });
    await miro.board.remove(it).catch(() => {});
    rollIds.add(m.rollId);
  }));

  const texts = await miro.board.get({ type: 'text' });
  for (const t of texts) {
    const lm = await t.getMetadata('dicelabel').catch(() => null);
    if (!lm || !rollIds.has(lm.rollId)) continue;
    const vals = (await diceOfRoll(lm.rollId)).map((d) => d.m.value);
    t.content = labelHtml(lm, vals, who).html;
    await t.sync();
  }
  return values;
}

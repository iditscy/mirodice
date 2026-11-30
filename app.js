// Free Miro dice roller — 3D tray in the panel, illustrated dice on the board
import DiceBox from './dice-box/dice-box.es.min.js';
import { diePng, PALETTE } from './dice-art.js';

const SIDES = [4, 6, 8, 10, 12, 20, 100];
let sides = 20, count = 1, mod = 0, busy = false;
let box = null;

// ---------- Helpers ----------
function rand(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return (buf[0] % n) + 1;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const modStr = (m) => (m > 0 ? `+${m}` : m < 0 ? `${m}` : '');
const label = (s) => `${s.count}d${s.sides}${modStr(s.mod)}`;
const variantOf = (s, v) => (s === 20 && v === 20 ? 'crit' : s === 20 && v === 1 ? 'fail' : '');
const newRollId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function whoAmI() {
  try { return ((await miro.board.getUserInfo()).name || '').split(' ')[0]; } catch { return ''; }
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

// ---------- 3D tray ----------
async function initTray() {
  try {
    const b = new DiceBox({
      container: '#tray',
      assetPath: 'assets/',
      origin: new URL('./', location.href).href,
      scale: 8,
      themeColor: PALETTE[20],
      offscreen: true,
    });
    await withTimeout(b.init(), 20000);
    box = b;
  } catch (e) {
    console.warn('3D dice unavailable, using plain random', e);
    box = null;
  }
}

// Roll a list of dice (e.g. [20, 20, 6]); returns values in the same order
async function getValues(list) {
  document.getElementById('hint').style.display = 'none';
  if (box) {
    try {
      const notation = list.map((s) => ({ qty: 1, sides: s, themeColor: PALETTE[s] }));
      const res = await withTimeout(box.roll(notation), 12000);
      const sorted = [...res].sort((a, b) => a.groupId - b.groupId || a.rollId - b.rollId);
      return list.map((s, i) => {
        let v = sorted[i] && sorted[i].value;
        if (s === 100 && v === 0) v = 100;
        return Number.isInteger(v) && v >= 1 && v <= s ? v : rand(s);
      });
    } catch (e) {
      console.warn('3D roll failed, using plain random', e);
    }
  }
  return list.map(rand);
}

// ---------- Board items ----------
async function makeDie(s, value, x, y, w, rotation) {
  try {
    const url = await diePng(s, value, variantOf(s, value));
    return await miro.board.createImage({ url, x, y, width: w, rotation });
  } catch (e) {
    // Fallback if Miro rejects the image
    console.warn('image failed, using shape', e);
    return await miro.board.createShape({
      shape: 'circle', x, y, width: w, height: w,
      content: value == null ? '' : `<p><strong>${value}</strong></p>`,
      style: { fillColor: PALETTE[s], color: '#ffffff', fontSize: Math.round(w / 3), textAlign: 'center', textAlignVertical: 'middle', borderColor: '#1a1a1a', borderWidth: 4 },
    });
  }
}

// Spin the dice on the board until `isDone()` is true
async function tumble(items, isDone) {
  let f = 0;
  while (!isDone() && f < 80) {
    for (const it of items) it.rotation = ((it.rotation || 0) + 35 + Math.random() * 60) % 360;
    try { await Promise.all(items.map((it) => it.sync())); } catch {}
    await sleep(100);
    f++;
  }
}

async function makeLabel(text, x, y, w, fontSize, meta) {
  const base = {
    content: text, x, y, width: w,
    style: { color: '#ffffff', fillColor: '#1e1a29', fillOpacity: 0.92, fontSize, textAlign: 'center', fontFamily: 'titan_one' },
  };
  let t;
  try { t = await miro.board.createText(base); }
  catch { delete base.style.fontFamily; t = await miro.board.createText(base); }
  await t.setMetadata('dicelabel', meta);
  return t;
}

const labelHtml = (meta, values, who) => {
  const total = values.reduce((a, b) => a + b, 0) + meta.mod;
  const detail = values.length > 1 || meta.mod ? ` (${values.join('+')}${modStr(meta.mod)})` : '';
  return { html: `<p><strong>${total}</strong> · ${label(meta)}${detail}${who ? ' · ' + who : ''}</p>`, total };
};

// ---------- Panel display ----------
function showResult(total, sub, kind) {
  const num = document.getElementById('num');
  num.textContent = total;
  num.className = 'num pop' + (kind ? ' ' + kind : '');
  setTimeout(() => num.classList.remove('pop'), 170);
  document.getElementById('sub').textContent = sub;
  document.getElementById('tag').innerHTML =
    kind === 'crit' ? '<span class="tag crit">NATURAL 20</span>' :
    kind === 'fail' ? '<span class="tag fail">NATURAL 1</span>' : '';
}

function log(text, total, kind, who) {
  const el = document.getElementById('log');
  el.querySelector('.empty')?.remove();
  const row = document.createElement('div');
  row.className = 'entry';
  row.innerHTML = `<div><div>${text}</div><div class="who">${who || ''}</div></div><div class="tot ${kind}">${total}</div>`;
  el.prepend(row);
  while (el.children.length > 30) el.lastChild.remove();
}

function report(spec, values, who) {
  const total = values.reduce((a, b) => a + b, 0) + spec.mod;
  const kind = spec.count === 1 ? variantOf(spec.sides, values[0]) : '';
  const detail = values.length > 1 || spec.mod ? `${values.join(' + ')}${spec.mod ? ' ' + modStr(spec.mod) : ''}` : '';
  showResult(total, `${label(spec)}${detail ? ' · ' + detail : ''}`, kind);
  log(`${label(spec)}${detail ? ' · ' + detail : ''}`, total, kind, who);
}

// ---------- Actions ----------
async function rollNew() {
  if (busy) return;
  busy = true;
  document.getElementById('roll').disabled = true;
  try {
    const spec = { sides, count, mod };
    const who = await whoAmI();
    const vp = await miro.board.viewport.get();
    const w = Math.min(220, Math.max(110, vp.width / 10));
    const cols = Math.min(count, 5), rows = Math.ceil(count / 5), gap = w * 1.15;
    const cx = vp.x + vp.width / 2, cy = vp.y + vp.height / 2;
    const pos = Array.from({ length: count }, (_, i) => ({
      x: cx + ((i % 5) - (Math.min(count - Math.floor(i / 5) * 5, 5) - 1) / 2) * gap,
      y: cy + (Math.floor(i / 5) - (rows - 1) / 2) * gap,
    }));

    // Blank dice tumble on the board while the 3D dice roll in the panel
    const temps = await Promise.all(pos.map((p) => makeDie(sides, null, p.x, p.y, w, Math.random() * 360)));
    let done = false;
    const spin = tumble(temps, () => done);
    const values = await getValues(Array(count).fill(sides));
    done = true;
    await spin;

    const rollId = newRollId();
    for (let i = 0; i < count; i++) {
      const d = await makeDie(sides, values[i], pos[i].x, pos[i].y, w, Math.random() * 20 - 10);
      await d.setMetadata('dice', { sides, value: values[i], rollId });
      await miro.board.remove(temps[i]);
    }
    if (count > 1 || mod) {
      const meta = { rollId, sides, count, mod, who };
      const { html } = labelHtml(meta, values, who);
      await makeLabel(html, cx, cy + (rows / 2) * gap + w * 0.1, Math.max(w * 2.2, 260), Math.round(Math.max(18, w / 5)), meta);
    }
    report(spec, values, who);
  } catch (e) {
    console.error(e);
    miro.board.notifications.showError('Roll failed — try again');
  } finally {
    busy = false;
    document.getElementById('roll').disabled = false;
  }
}

// Find every die on the board from a given roll
async function diceOfRoll(rollId) {
  const imgs = await miro.board.get({ type: ['image', 'shape'] });
  const out = [];
  for (const it of imgs) {
    try { const m = await it.getMetadata('dice'); if (m && m.rollId === rollId) out.push({ it, m }); } catch {}
  }
  return out;
}

async function rerollItems(items) {
  // Work out which dice to reroll (clicking a label rerolls its whole roll)
  const targets = new Map();
  for (const it of items) {
    let m = null;
    try { m = await it.getMetadata('dice'); } catch {}
    if (m && m.sides) { targets.set(it.id, { it, m }); continue; }
    let lm = null;
    try { lm = await it.getMetadata('dicelabel'); } catch {}
    if (lm && lm.rollId) for (const d of await diceOfRoll(lm.rollId)) targets.set(d.it.id, d);
  }
  const list = [...targets.values()];
  if (!list.length) return false;

  let done = false;
  const spin = tumble(list.map((d) => d.it), () => done);
  const values = await getValues(list.map((d) => d.m.sides));
  done = true;
  await spin;

  const who = await whoAmI();
  const rollIds = new Set();
  for (let i = 0; i < list.length; i++) {
    const { it, m } = list[i];
    const d = await makeDie(m.sides, values[i], it.x, it.y, it.width, Math.random() * 20 - 10);
    await d.setMetadata('dice', { ...m, value: values[i] });
    await miro.board.remove(it);
    rollIds.add(m.rollId);
  }

  // Update totals on any labels
  const texts = await miro.board.get({ type: 'text' });
  for (const t of texts) {
    let lm = null;
    try { lm = await t.getMetadata('dicelabel'); } catch {}
    if (!lm || !rollIds.has(lm.rollId)) continue;
    const vals = (await diceOfRoll(lm.rollId)).map((d) => d.m.value);
    t.content = labelHtml(lm, vals, who).html;
    await t.sync();
  }

  // Panel summary
  const s0 = list[0].m.sides;
  if (list.length === 1) report({ sides: s0, count: 1, mod: 0 }, values, who);
  else {
    const total = values.reduce((a, b) => a + b, 0);
    showResult(total, `Rerolled ${list.length} dice · ${values.join(', ')}`, '');
    log(`Reroll · ${values.join(', ')}`, total, '', who);
  }
  return true;
}

async function rerollSelected() {
  if (busy) return;
  busy = true;
  try {
    const sel = await miro.board.getSelection();
    if (!(await rerollItems(sel))) miro.board.notifications.showInfo('Select a die on the board first');
  } catch (e) {
    console.error(e);
  } finally {
    busy = false;
  }
}

// ---------- Build UI ----------
function updateRollBtn() {
  document.getElementById('roll').textContent = `Roll ${count}d${sides}${modStr(mod)}`;
  document.getElementById('countVal').textContent = count;
  document.getElementById('modVal').textContent = mod >= 0 ? `+${mod}` : `${mod}`;
}

const wrap = document.getElementById('dice');
for (const s of SIDES) {
  const b = document.createElement('button');
  b.className = 'die' + (s === sides ? ' on' : '');
  b.innerHTML = `<img alt=""><span>d${s}</span>`;
  diePng(s, s === 6 ? 6 : s, '').then((u) => (b.querySelector('img').src = u)).catch(() => {});
  b.onclick = () => {
    sides = s;
    wrap.querySelectorAll('.die').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    updateRollBtn();
  };
  wrap.appendChild(b);
}

document.querySelectorAll('.stepper button').forEach((b) => {
  b.onclick = () => {
    const d = +b.dataset.d;
    if (b.dataset.t === 'count') count = Math.min(20, Math.max(1, count + d));
    else mod = Math.min(50, Math.max(-50, mod + d));
    updateRollBtn();
  };
});

document.getElementById('roll').onclick = rollNew;
document.getElementById('reroll').onclick = rerollSelected;
updateRollBtn();
initTray();

// Optional: reroll a die just by clicking it (only while this panel is open)
miro.board.ui.on('selection:update', async (event) => {
  if (!document.getElementById('auto').checked || busy) return;
  if (event.items.length !== 1) return;
  busy = true;
  try { await rerollItems(event.items); } catch (e) { console.error(e); } finally { busy = false; }
});

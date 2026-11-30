// Free Miro dice roller — 3D tray in the panel, illustrated dice on the board
import DiceBox from './dice-box/dice-box.es.min.js';
import { diePng, THEMES, warm } from './dice-art.js?v=5';
import { rand, sleep, modStr, label, variantOf, whoAmI, makeDie, tumble, labelHtml, makeLabel, findTargets, reroll } from './board.js?v=5';

const SIDES = [4, 6, 8, 10, 12, 20, 100];
let sides = 20, count = 1, mod = 0, busy = false;
let box = null, boxReady = null;

// ---------- Settings (remembered in this browser) ----------
const DEFAULTS = { kawaii: false, use3d: true, label: true };
let opts = { ...DEFAULTS };
try { opts = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('diceOpts') || '{}') }; } catch {}
const saveOpts = () => { try { localStorage.setItem('diceOpts', JSON.stringify(opts)); } catch {} };
const theme = () => (opts.kawaii ? 'kawaii' : 'fantasy');
const colour = (s) => THEMES[theme()][s];

// ---------- Helpers ----------
const newRollId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// ---------- 3D tray ----------
function initTray() {
  boxReady = (async () => {
    try {
      const b = new DiceBox({
        container: '#tray',
        assetPath: 'assets/',
        origin: new URL('./', location.href).href,
        scale: 8,
        themeColor: colour(20),
        offscreen: true,
        // settle faster so results come in sooner
        angularDamping: 0.6,
        linearDamping: 0.55,
        settleTimeout: 3500,
      });
      await withTimeout(b.init(), 20000);
      box = b;
    } catch (e) {
      console.warn('3D dice unavailable, using plain random', e);
      box = null;
    }
  })();
}

// Roll a list of dice (e.g. [20, 20, 6]); returns values in the same order
async function getValues(list) {
  document.getElementById('hint').style.display = 'none';
  if (opts.use3d && box) {
    try {
      const notation = list.map((s) => ({ qty: 1, sides: s, themeColor: colour(s) }));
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
  if (box) try { box.clear(); } catch {}
  return list.map(rand);
}

// ---------- Panel display ----------
function showResult(total, sub, kind) {
  const num = document.getElementById('num');
  num.textContent = total;
  num.className = 'num pop' + (kind ? ' ' + kind : '');
  setTimeout(() => num.classList.remove('pop'), 170);
  document.getElementById('sub').textContent = sub;
  const k = opts.kawaii;
  document.getElementById('tag').innerHTML =
    kind === 'crit' ? `<span class="tag crit">${k ? '✧ NAT 20 ✧' : 'NATURAL 20'}</span>` :
    kind === 'fail' ? `<span class="tag fail">${k ? 'nat 1 (｡•́︿•̀｡)' : 'NATURAL 1'}</span>` : '';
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
    const th = theme();
    const [who, vp] = await Promise.all([whoAmI(), miro.board.viewport.get()]);
    const w = Math.min(220, Math.max(110, vp.width / 10));
    const rows = Math.ceil(count / 5), gap = w * 1.15;
    const cx = vp.x + vp.width / 2, cy = vp.y + vp.height / 2;
    const pos = Array.from({ length: count }, (_, i) => ({
      x: cx + ((i % 5) - (Math.min(count - Math.floor(i / 5) * 5, 5) - 1) / 2) * gap,
      y: cy + (Math.floor(i / 5) - (rows - 1) / 2) * gap,
    }));

    let values, temps = [];
    if (opts.use3d && box) {
      // Blank dice spin on the board while the 3D dice roll in the panel
      const rolling = getValues(Array(count).fill(sides));
      let done = false;
      rolling.finally(() => { done = true; });
      temps = await Promise.all(pos.map((p) => makeDie(sides, null, p.x, p.y, w, Math.random() * 360, th)));
      const spin = tumble(temps, () => done);
      values = await rolling;
      done = true;
      report(spec, values, who); // show in the panel straight away
      await spin;
    } else {
      values = await getValues(Array(count).fill(sides));
      report(spec, values, who);
    }

    // Place the final dice all at once
    const rollId = newRollId();
    await Promise.all(pos.map(async (p, i) => {
      const d = await makeDie(sides, values[i], p.x, p.y, w, Math.random() * 20 - 10, th);
      await d.setMetadata('dice', { sides, value: values[i], rollId, theme: th });
    }));
    await Promise.all(temps.map((t) => miro.board.remove(t).catch(() => {})));

    if (opts.label && (count > 1 || mod)) {
      const meta = { rollId, sides, count, mod, who, theme: th };
      await makeLabel(labelHtml(meta, values, who).html, cx, cy + (rows / 2) * gap + w * 0.1,
        Math.max(w * 2.2, 260), Math.round(Math.max(18, w / 5)), meta);
    }
  } catch (e) {
    console.error(e);
    miro.board.notifications.showError('Roll failed — try again');
  } finally {
    busy = false;
    document.getElementById('roll').disabled = false;
  }
}

async function rerollItems(items) {
  const list = await findTargets(items);
  if (!list.length) return false;
  await reroll(list, getValues, {
    spinWhile: !!(opts.use3d && box),
    onValues: (l, values, who) => {
      if (l.length === 1) report({ sides: l[0].m.sides, count: 1, mod: 0 }, values, who);
      else {
        const total = values.reduce((a, b) => a + b, 0);
        showResult(total, `Rerolled ${l.length} dice · ${values.join(', ')}`, '');
        log(`Reroll · ${values.join(', ')}`, total, '', who);
      }
    },
  });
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
  document.getElementById('roll').textContent = `Roll ${count}d${sides}${modStr(mod)}${opts.kawaii ? ' ✧' : ''}`;
  document.getElementById('countVal').textContent = count;
  document.getElementById('modVal').textContent = mod >= 0 ? `+${mod}` : `${mod}`;
}

const wrap = document.getElementById('dice');
function buildDiceButtons() {
  wrap.innerHTML = '';
  for (const s of SIDES) {
    const b = document.createElement('button');
    b.className = 'die' + (s === sides ? ' on' : '');
    b.innerHTML = `<img alt=""><span>d${s}</span>`;
    diePng(s, s === 6 ? 6 : s, '', theme()).then((u) => (b.querySelector('img').src = u)).catch(() => {});
    b.onclick = () => {
      sides = s;
      wrap.querySelectorAll('.die').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      updateRollBtn();
      warm(s, theme());
    };
    wrap.appendChild(b);
  }
}

function applyTheme() {
  document.body.classList.toggle('kawaii', opts.kawaii);
  document.documentElement.style.background = opts.kawaii ? '#fff0f6' : '';
  document.getElementById('titleText').textContent = opts.kawaii ? '♡ Dice Tray ♡' : 'Dice Tray';
  document.getElementById('hint').textContent = opts.kawaii ? 'pick a die & roll ✧' : 'Pick a die and roll';
  buildDiceButtons();
  updateRollBtn();
  warm(sides, theme());
}

document.querySelectorAll('.stepper button').forEach((b) => {
  b.onclick = () => {
    const d = +b.dataset.d;
    if (b.dataset.t === 'count') count = Math.min(20, Math.max(1, count + d));
    else mod = Math.min(50, Math.max(-50, mod + d));
    updateRollBtn();
  };
});

const bindOpt = (id, key, after) => {
  const el = document.getElementById(id);
  el.checked = opts[key];
  el.onchange = () => { opts[key] = el.checked; saveOpts(); after && after(); };
};
bindOpt('optKawaii', 'kawaii', applyTheme);
bindOpt('opt3d', 'use3d', () => { if (!opts.use3d && box) try { box.clear(); } catch {} });
bindOpt('optLabel', 'label');

document.getElementById('roll').onclick = rollNew;
document.getElementById('reroll').onclick = rerollSelected;
applyTheme();
initTray();
whoAmI();

// Optional: reroll a die by clicking it — ignored if you drag it instead
miro.board.ui.on('selection:update', async (event) => {
  if (!document.getElementById('auto').checked || busy) return;
  if (event.items.length !== 1) return;
  const it = event.items[0];
  const x0 = it.x, y0 = it.y;
  await sleep(450);
  try {
    const [now] = await miro.board.get({ id: it.id });
    if (!now || Math.abs(now.x - x0) > 2 || Math.abs(now.y - y0) > 2) return; // it was a drag
    const sel = await miro.board.getSelection();
    if (sel.length !== 1 || sel[0].id !== it.id) return;
    if (busy) return;
    busy = true;
    await rerollItems([now]);
  } catch (e) { console.error(e); } finally { busy = false; }
});

// Free Miro dice roller — panel logic

// Board look per die: Miro shape, border colour
const DICE = {
  4:   { shape: 'triangle',        border: '#ff7a8a' },
  6:   { shape: 'round_rectangle', border: '#ffb84d' },
  8:   { shape: 'rhombus',         border: '#4fd18b' },
  10:  { shape: 'pentagon',        border: '#4fb3ff' },
  12:  { shape: 'octagon',         border: '#c77dff' },
  20:  { shape: 'hexagon',         border: '#9b7bff' },
  100: { shape: 'circle',          border: '#ff8fd1' },
};

// Panel icons (simple outlines)
const ICONS = {
  4:   '<polygon points="12,3 21,20 3,20"/>',
  6:   '<rect x="4" y="4" width="16" height="16" rx="3"/>',
  8:   '<polygon points="12,2 21,12 12,22 3,12"/><line x1="3" y1="12" x2="21" y2="12"/>',
  10:  '<polygon points="12,2 21,10 12,22 3,10"/><polyline points="3,10 12,14 21,10"/><line x1="12" y1="14" x2="12" y2="22"/>',
  12:  '<polygon points="12,2 21,8.5 17.5,20 6.5,20 3,8.5"/><polygon points="12,7 16.5,10.5 14.8,16 9.2,16 7.5,10.5"/>',
  20:  '<polygon points="12,2 21,7 21,17 12,22 3,17 3,7"/><polygon points="12,6 17,15 7,15"/>',
  100: '<circle cx="12" cy="12" r="9"/><text x="12" y="15.5" font-size="8" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">%</text>',
};

const BOARD = {
  fill: '#1e1a29',
  text: '#ffffff',
  critFill: '#ffc94d', critText: '#2a1d00',
  failFill: '#ff5d6c', failText: '#2a0006',
};

let sides = 20, count = 1, mod = 0, busy = false;

// Fair random number 1..n
function rand(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return (buf[0] % n) + 1;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const modStr = (m) => (m > 0 ? `+${m}` : m < 0 ? `${m}` : '');
const label = (s) => `${s.count}d${s.sides}${modStr(s.mod)}`;

// Crit only counts on a single d20
function critType(spec, rolls) {
  if (spec.sides !== 20 || spec.count !== 1) return '';
  if (rolls[0] === 20) return 'crit';
  if (rolls[0] === 1) return 'fail';
  return '';
}

function boardHtml(spec, rolls, who) {
  const total = rolls.reduce((a, b) => a + b, 0) + spec.mod;
  let html = `<p><strong>${total}</strong></p>`;
  const detail = rolls.length > 1 || spec.mod ? `${rolls.join('+')}${modStr(spec.mod)}` : '';
  html += `<p>${label(spec)}${detail ? ' · ' + detail : ''}</p>`;
  if (who) html += `<p>${who}</p>`;
  return { html, total };
}

async function whoAmI() {
  try { return ((await miro.board.getUserInfo()).name || '').split(' ')[0]; } catch { return ''; }
}

function applyStyle(item, kind) {
  item.style.fillColor = kind === 'crit' ? BOARD.critFill : kind === 'fail' ? BOARD.failFill : BOARD.fill;
  item.style.color = kind === 'crit' ? BOARD.critText : kind === 'fail' ? BOARD.failText : BOARD.text;
}

async function animate(item, spec, who) {
  applyStyle(item, '');
  for (let i = 0; i < 5; i++) {
    const fake = Array.from({ length: spec.count }, () => rand(spec.sides));
    item.content = boardHtml(spec, fake, '').html;
    await item.sync();
    showPanel(fake.reduce((a, b) => a + b, 0) + spec.mod, '…', '', false);
    await sleep(110);
  }
  const rolls = Array.from({ length: spec.count }, () => rand(spec.sides));
  const r = boardHtml(spec, rolls, who);
  const kind = critType(spec, rolls);
  applyStyle(item, kind);
  item.content = r.html;
  await item.sync();
  return { rolls, total: r.total, kind };
}

// ---------- Panel UI ----------
function showPanel(total, sub, kind, pop) {
  const num = document.getElementById('num');
  num.textContent = total;
  num.className = 'num' + (kind ? ' ' + kind : '') + (pop ? ' pop' : '');
  if (pop) setTimeout(() => num.classList.remove('pop'), 160);
  document.getElementById('sub').textContent = sub;
  document.getElementById('tag').innerHTML =
    kind === 'crit' ? '<span class="tag crit">NATURAL 20</span>' :
    kind === 'fail' ? '<span class="tag fail">NATURAL 1</span>' : '';
}

function log(spec, res, who) {
  const box = document.getElementById('log');
  box.querySelector('.empty')?.remove();
  const el = document.createElement('div');
  el.className = 'entry';
  const detail = res.rolls.length > 1 || spec.mod ? ` · ${res.rolls.join('+')}${modStr(spec.mod)}` : '';
  el.innerHTML = `<div><div>${label(spec)}${detail}</div><div class="who">${who || ''}</div></div>` +
    `<div class="tot ${res.kind}">${res.total}</div>`;
  box.prepend(el);
  while (box.children.length > 30) box.lastChild.remove();
}

function done(spec, res, who) {
  const detail = res.rolls.length > 1 || spec.mod ? `${res.rolls.join(' + ')}${spec.mod ? ' ' + modStr(spec.mod) : ''}` : label(spec);
  showPanel(res.total, detail, res.kind, true);
  log(spec, res, who);
}

function updateRollBtn() {
  document.getElementById('roll').textContent = `Roll ${count}d${sides}${modStr(mod)}`;
  document.getElementById('countVal').textContent = count;
  document.getElementById('modVal').textContent = mod >= 0 ? `+${mod}` : `${mod}`;
}

// ---------- Actions ----------
async function rollNew() {
  if (busy) return;
  busy = true;
  try {
    const spec = { sides, count, mod };
    const who = await whoAmI();
    const vp = await miro.board.viewport.get();
    const size = Math.min(260, Math.max(160, vp.width / 8));
    const base = {
      shape: DICE[sides].shape,
      content: '<p><strong>…</strong></p>',
      x: vp.x + vp.width / 2 + (Math.random() - 0.5) * size,
      y: vp.y + vp.height / 2 + (Math.random() - 0.5) * size,
      width: size,
      height: size,
      style: {
        fillColor: BOARD.fill,
        borderColor: DICE[sides].border,
        borderWidth: 8,
        fontSize: Math.round(size / 6),
        textAlign: 'center',
        textAlignVertical: 'middle',
        color: BOARD.text,
        fontFamily: 'titan_one',
      },
    };
    let item;
    try { item = await miro.board.createShape(base); }
    catch { delete base.style.fontFamily; item = await miro.board.createShape(base); }
    await item.setMetadata('dice', spec);
    const res = await animate(item, spec, who);
    done(spec, res, who);
  } catch (e) {
    console.error(e);
    miro.board.notifications.showError('Roll failed — try again');
  } finally {
    busy = false;
  }
}

async function rerollItems(items) {
  const who = await whoAmI();
  let any = false;
  for (const item of items) {
    if (item.type !== 'shape') continue;
    let spec;
    try { spec = await item.getMetadata('dice'); } catch { spec = null; }
    if (!spec || !spec.sides) continue;
    any = true;
    const res = await animate(item, spec, who);
    done(spec, res, who);
  }
  return any;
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
const wrap = document.getElementById('dice');
Object.keys(DICE).forEach((s) => {
  const b = document.createElement('button');
  b.className = 'die' + (+s === sides ? ' on' : '');
  b.style.color = DICE[s].border;
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">${ICONS[s]}</svg><span style="color:#f1ecff">d${s}</span>`;
  b.onclick = () => {
    sides = +s;
    wrap.querySelectorAll('.die').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    updateRollBtn();
  };
  wrap.appendChild(b);
});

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

// Optional: reroll a die just by clicking it (only while this panel is open)
miro.board.ui.on('selection:update', async (event) => {
  if (!document.getElementById('auto').checked || busy) return;
  if (event.items.length !== 1) return;
  busy = true;
  try { await rerollItems(event.items); } finally { busy = false; }
});

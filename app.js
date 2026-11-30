// Free Miro dice roller — panel logic
const DICE = {
  4:   { shape: 'triangle',        color: '#ffd6d6' },
  6:   { shape: 'round_rectangle', color: '#fff1b8' },
  8:   { shape: 'rhombus',         color: '#d6f5d6' },
  10:  { shape: 'pentagon',        color: '#d6ecff' },
  12:  { shape: 'octagon',         color: '#ead6ff' },
  20:  { shape: 'hexagon',         color: '#e8e0ff' },
  100: { shape: 'circle',          color: '#ffe3c7' },
};

let sides = 20;
let busy = false;

// Fair random number 1..n
function rand(n) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return (buf[0] % n) + 1;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function label(count, s, mod) {
  let t = `${count}d${s}`;
  if (mod > 0) t += `+${mod}`;
  if (mod < 0) t += `${mod}`;
  return t;
}

function content(spec, rolls, who) {
  const total = rolls.reduce((a, b) => a + b, 0) + spec.mod;
  let html = `<p><strong>${total}</strong></p>`;
  if (rolls.length > 1 || spec.mod !== 0) {
    html += `<p>${rolls.join(' + ')}${spec.mod ? (spec.mod > 0 ? ' + ' : ' − ') + Math.abs(spec.mod) : ''}</p>`;
  }
  html += `<p>${label(spec.count, spec.sides, spec.mod)}${who ? ' · ' + who : ''}</p>`;
  return { html, total };
}

async function whoAmI() {
  try { return (await miro.board.getUserInfo()).name || ''; } catch { return ''; }
}

// Shuffle the numbers a few times, then land on the final result
async function animate(item, spec, who) {
  for (let i = 0; i < 4; i++) {
    const fake = Array.from({ length: spec.count }, () => rand(spec.sides));
    item.content = content(spec, fake, '').html;
    await item.sync();
    await sleep(140);
  }
  const rolls = Array.from({ length: spec.count }, () => rand(spec.sides));
  const result = content(spec, rolls, who);
  item.content = result.html;
  await item.sync();
  return { rolls, total: result.total };
}

function log(spec, res, who) {
  const el = document.createElement('div');
  el.textContent = `${who ? who + ': ' : ''}${label(spec.count, spec.sides, spec.mod)} → ${res.total}` +
    (res.rolls.length > 1 ? `  (${res.rolls.join(', ')})` : '');
  document.getElementById('log').prepend(el);
}

async function rollNew() {
  if (busy) return;
  busy = true;
  try {
    const spec = {
      sides,
      count: Math.min(20, Math.max(1, parseInt(document.getElementById('count').value, 10) || 1)),
      mod: parseInt(document.getElementById('mod').value, 10) || 0,
    };
    const who = await whoAmI();
    const vp = await miro.board.viewport.get();
    const size = 160;
    const item = await miro.board.createShape({
      shape: DICE[sides].shape,
      content: '<p><strong>…</strong></p>',
      x: vp.x + vp.width / 2 + (Math.random() - 0.5) * 120,
      y: vp.y + vp.height / 2 + (Math.random() - 0.5) * 120,
      width: size,
      height: size,
      style: {
        fillColor: DICE[sides].color,
        borderColor: '#333333',
        borderWidth: 3,
        fontSize: 24,
        textAlign: 'center',
        textAlignVertical: 'middle',
        color: '#1a1a1a',
      },
    });
    await item.setMetadata('dice', spec);
    const res = await animate(item, spec, who);
    log(spec, res, who);
  } catch (e) {
    console.error(e);
    miro.board.notifications.showError('Roll failed — try again');
  } finally {
    busy = false;
  }
}

async function rerollItems(items) {
  const who = await whoAmI();
  for (const item of items) {
    if (item.type !== 'shape') continue;
    let spec;
    try { spec = await item.getMetadata('dice'); } catch { spec = null; }
    if (!spec || !spec.sides) continue;
    const res = await animate(item, spec, who);
    log(spec, res, who);
  }
}

async function rerollSelected() {
  if (busy) return;
  busy = true;
  try {
    const sel = await miro.board.getSelection();
    if (!sel.length) {
      miro.board.notifications.showInfo('Select a die on the board first');
      return;
    }
    await rerollItems(sel);
  } catch (e) {
    console.error(e);
  } finally {
    busy = false;
  }
}

// Build dice buttons
const wrap = document.getElementById('dice');
Object.keys(DICE).forEach((s) => {
  const b = document.createElement('button');
  b.textContent = 'd' + s;
  if (+s === sides) b.classList.add('on');
  b.onclick = () => {
    sides = +s;
    wrap.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    document.getElementById('roll').textContent = 'Roll d' + s;
  };
  wrap.appendChild(b);
});

document.getElementById('roll').onclick = rollNew;
document.getElementById('reroll').onclick = rerollSelected;

// Optional: reroll a die just by clicking it (only while this panel is open)
miro.board.ui.on('selection:update', async (event) => {
  if (!document.getElementById('auto').checked || busy) return;
  if (event.items.length !== 1) return;
  busy = true;
  try { await rerollItems(event.items); } finally { busy = false; }
});

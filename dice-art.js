// Draws gem-style dice as SVG, then converts to PNG for the Miro board

export const PALETTE = {
  4: '#e5484d', 6: '#f0a020', 8: '#2fb36d', 10: '#2f8fe0',
  12: '#8e5bd8', 20: '#6c5ce7', 100: '#e05ba0',
  crit: '#f2b632', fail: '#c92a3a',
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

const pts = (a) => a.map((p) => p.join(',')).join(' ');
const poly = (a, fill, stroke, sw = 2) =>
  `<polygon points="${pts(a)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;

function numberText(v, x, y, fs, sides) {
  if (v == null) return '';
  const s = String(v);
  let out = `<text x="${x}" y="${y}" font-family="Arial Black, Arial, Helvetica, sans-serif" font-weight="900" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" stroke="rgba(0,0,0,0.45)" stroke-width="${fs / 9}" paint-order="stroke" stroke-linejoin="round">${s}</text>`;
  if ((s === '6' || s === '9') && sides >= 8) {
    out += `<rect x="${x - fs * 0.22}" y="${y + fs * 0.42}" width="${fs * 0.44}" height="${fs * 0.08}" rx="${fs * 0.04}" fill="#ffffff" stroke="rgba(0,0,0,0.45)" stroke-width="1.5"/>`;
  }
  return out;
}

// Generic faceted die: facets [[points, shadeAmt]], front points, text pos
function faceted(base, facets, front, outline, tx, ty, fs, value, sides) {
  const edge = shade(base, -0.45);
  let s = '';
  for (const [p, a] of facets) s += poly(p, shade(base, a), edge);
  s += poly(front, shade(base, 0.06), edge);
  s += `<polygon points="${pts(front)}" fill="url(#gloss)"/>`;
  s += `<polygon points="${pts(outline)}" fill="none" stroke="${shade(base, -0.55)}" stroke-width="3.5" stroke-linejoin="round"/>`;
  s += numberText(value, tx, ty, fs, sides);
  return s;
}

const HEX = [[100, 8], [179.7, 54], [179.7, 146], [100, 192], [20.3, 146], [20.3, 54]];

function d4(base, v) {
  const T = [100, 8], R = [192, 178], L = [8, 178], t = [100, 62], r = [152, 152], l = [48, 152];
  return faceted(base, [[[T, t, l, L], 0.2], [[T, R, r, t], -0.12], [[L, l, r, R], -0.32]],
    [t, r, l], [T, R, L], 100, 124, 48, v, 4);
}

function d8(base, v) {
  const [H0, H1, H2, H3, H4, H5] = HEX;
  return faceted(base, [[[H0, H1, H2], -0.15], [[H2, H3, H4], -0.32], [[H4, H5, H0], 0.18]],
    [H0, H2, H4], HEX, 100, 102, 62, v, 8);
}

function d10(base, v, fs = 52) {
  const Top = [100, 6], R1 = [190, 92], R2 = [178, 132], Bot = [100, 196], L2 = [22, 132], L1 = [10, 92];
  const fR = [152, 106], fB = [100, 142], fL = [48, 106];
  return faceted(base, [
    [[Top, R1, fR], -0.06], [[fR, R1, R2, Bot, fB], -0.28],
    [[fL, fB, Bot, L2, L1], -0.16], [[Top, fL, L1], 0.2],
  ], [Top, fR, fB, fL], [Top, R1, R2, Bot, L2, L1], 100, 98, fs, v, 10);
}

function d12(base, v) {
  const c = 100, rad = (d) => (d * Math.PI) / 180;
  const O = Array.from({ length: 10 }, (_, k) => [c + 94 * Math.cos(rad(-90 + 36 * k)), c + 94 * Math.sin(rad(-90 + 36 * k))]);
  const P = Array.from({ length: 5 }, (_, i) => [c + 52 * Math.cos(rad(-90 + 72 * i)), c + 52 * Math.sin(rad(-90 + 72 * i))]);
  const facets = [];
  for (let i = 0; i < 5; i++) {
    const a = rad(-90 + 72 * i + 36);
    facets.push([[P[i], O[2 * i], O[2 * i + 1], O[(2 * i + 2) % 10], P[(i + 1) % 5]], -0.28 * Math.sin(a) - 0.08 * Math.cos(a)]);
  }
  return faceted(base, facets, P, O, 100, 102, 50, v, 12);
}

function d20(base, v) {
  const [H0, H1, H2, H3, H4, H5] = HEX;
  const T0 = [100, 30], T1 = [162, 140], T2 = [38, 140];
  return faceted(base, [
    [[H0, H1, T0], 0.22], [[H1, T1, T0], 0.02], [[H1, H2, T1], -0.12],
    [[H2, H3, T1], -0.26], [[H3, T2, T1], -0.2], [[H3, H4, T2], -0.32],
    [[H4, H5, T2], -0.14], [[H5, T0, T2], 0.1], [[H5, H0, T0], 0.3],
  ], [T0, T1, T2], HEX, 100, 106, 46, v, 20);
}

function d6(base, v) {
  const edge = shade(base, -0.5);
  let s = `<rect x="12" y="16" width="176" height="176" rx="32" fill="${shade(base, -0.3)}" stroke="${edge}" stroke-width="3.5"/>`;
  s += `<rect x="14" y="10" width="168" height="166" rx="28" fill="${shade(base, 0.04)}" stroke="${edge}" stroke-width="2"/>`;
  s += `<rect x="14" y="10" width="168" height="166" rx="28" fill="url(#gloss)"/>`;
  if (v != null) {
    const X = [54, 98, 142], Y = [50, 93, 136];
    const at = { tl: [X[0], Y[0]], tr: [X[2], Y[0]], ml: [X[0], Y[1]], c: [X[1], Y[1]], mr: [X[2], Y[1]], bl: [X[0], Y[2]], br: [X[2], Y[2]] };
    const L = { 1: ['c'], 2: ['tr', 'bl'], 3: ['tr', 'c', 'bl'], 4: ['tl', 'tr', 'bl', 'br'], 5: ['tl', 'tr', 'c', 'bl', 'br'], 6: ['tl', 'tr', 'ml', 'mr', 'bl', 'br'] }[v] || [];
    const r = v === 1 ? 20 : 15;
    for (const k of L) {
      const [x, y] = at[k];
      s += `<circle cx="${x + 1.5}" cy="${y + 2.5}" r="${r}" fill="rgba(0,0,0,0.3)"/>`;
      s += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fffaf0" stroke="${edge}" stroke-width="2.5"/>`;
    }
  }
  return s;
}

export function dieSvg(sides, value, variant = '') {
  const base = variant === 'crit' ? PALETTE.crit : variant === 'fail' ? PALETTE.fail : PALETTE[sides];
  let body;
  switch (sides) {
    case 4: body = d4(base, value); break;
    case 6: body = d6(base, value); break;
    case 8: body = d8(base, value); break;
    case 10: body = d10(base, value); break;
    case 12: body = d12(base, value); break;
    case 20: body = d20(base, value); break;
    default: body = d10(base, value, String(value).length > 2 ? 36 : 44);
  }
  const glow = variant === 'crit'
    ? `<circle cx="100" cy="100" r="98" fill="url(#halo)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 214" width="400" height="428">
<defs>
<radialGradient id="shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#000" stop-opacity="0.35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="gloss" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.38"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0.6" stop-color="#ffd76a" stop-opacity="0.55"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient>
</defs>
${glow}<ellipse cx="100" cy="203" rx="80" ry="9" fill="url(#shadow)"/>
${body}
</svg>`;
}

const cache = new Map();
export async function diePng(sides, value, variant = '') {
  const key = `${sides}|${value}|${variant}`;
  if (cache.has(key)) return cache.get(key);
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(dieSvg(sides, value, variant));
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = 400; cv.height = 428;
  cv.getContext('2d').drawImage(img, 0, 0, 400, 428);
  const url = cv.toDataURL('image/png');
  cache.set(key, url);
  return url;
}

// circuit, the deep chapter: the drawings the lab bench shows (a captured bus, a measured filter,
// a tuning error...). Each one takes numbers and returns an SVG string: no DOM, so node can run them.
import * as D from './deep.js';

const C = '#e8875f', INK = '#e4e4e4', DIM = '#949494', FAINT = '#646464', LINE = '#313131', BLUE = '#7fb2e5', GOOD = '#8fd18a', BAD = '#ef7d6b', GOLD = '#f2c46a';
const svg = (h, body) => `<svg viewBox="0 0 560 ${h}" class="cir-svg">${body}</svg>`;
const text = (x, y, s, { size = 10, fill = DIM, anchor = 'start' } = {}) => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${s}</text>`;
const fin = x => typeof x === 'number' && Number.isFinite(x);

/**
 * SCL and SDA as a logic analyser shows them. opts: { reveal: write each byte under its bits,
 *   got: [numbers] the learner's bytes (ticked or crossed under theirs), note }
 */
export function busFig(wave, { reveal = false, got = null, note = '' } = {}) {
  const N = wave.scl.length, x = i => 14 + i / N * 532;
  const row = (list, hi, lo) => { let p = `M${x(0)} ${list[0] ? hi : lo}`; for (let i = 1; i < N; i++) { if (list[i] !== list[i - 1]) p += ` H${x(i).toFixed(1)} V${list[i] ? hi : lo}`; } return p + ` H${x(N)}`; };
  const o = [];
  const wide = 532 / N * 4;                                  // one bit cell, in pixels
  for (const c of wave.cells) {
    const x0 = x(c.at), w = x(c.at + c.n) - x0;
    if (c.kind === 'bit') o.push(`<rect x="${x0.toFixed(1)}" y="22" width="${w.toFixed(1)}" height="104" fill="${c.index % 2 ? '#141414' : '#0c0c0c'}"/>`);
    else if (c.kind === 'ack') o.push(`<rect x="${x0.toFixed(1)}" y="22" width="${w.toFixed(1)}" height="104" fill="${BLUE}" opacity=".16"/>` + (wide > 13 ? text(x0 + w / 2, 138, 'ack', { size: 8.5, fill: BLUE, anchor: 'middle' }) : ''));
    else o.push(`<rect x="${x0.toFixed(1)}" y="22" width="${w.toFixed(1)}" height="104" fill="${GOLD}" opacity=".12"/>` + text(x0 + w / 2, 138, c.kind, { size: 8.5, fill: GOLD, anchor: 'middle' }));
  }
  o.push(text(14, 14, 'SCL (the clock)', { fill: FAINT }), `<path d="${row(wave.scl, 32, 56)}" fill="none" stroke="${INK}" stroke-width="1.6"/>`);
  o.push(text(14, 78, 'SDA (the data): read it at each dot', { fill: FAINT }), `<path d="${row(wave.sda, 90, 114)}" fill="none" stroke="${C}" stroke-width="2"/>`);
  for (const c of wave.cells) if (c.kind === 'bit' || c.kind === 'ack') {
    const cx = x(c.at + 3), y = c.bit ? 90 : 114;
    o.push(`<circle cx="${cx.toFixed(1)}" cy="${y}" r="${wide > 13 ? 2.6 : 1.8}" fill="${c.kind === 'ack' ? BLUE : INK}"/>`);
    if (reveal && c.kind === 'bit' && wide > 13) o.push(text(cx, 104, c.bit, { size: 9, fill: DIM, anchor: 'middle' }));
  }
  // one bracket under each byte
  wave.bytes.forEach((b, k) => {
    const cells = wave.cells.filter(c => c.kind === 'bit' && c.index === k), x0 = x(cells[0].at) + 1, x1 = x(cells[7].at + 4) - 1;
    const mine = got && got[k] !== undefined ? got[k] : undefined, ok = mine === b;
    const col = mine === undefined ? FAINT : ok ? GOOD : BAD;
    o.push(`<path d="M${x0.toFixed(1)} 144 v5 H${x1.toFixed(1)} v-5" fill="none" stroke="${col}"/>`);
    const label = reveal ? D.hex(b) : mine === undefined ? 'byte ' + (k + 1) : (ok ? '✓ ' : '✗ ') + D.hex(mine);
    o.push(text((x0 + x1) / 2, 162, label, { size: wide > 13 ? 11 : 9.5, fill: reveal ? INK : col, anchor: 'middle' }));
  });
  if (note) o.push(text(14, 182, note, { fill: FAINT }));
  return svg(note ? 190 : 172, o.join(''));
}

/** a high-pass, measured: dots where the learner's filter was measured, the textbook curve behind them */
export function respFig(m, fc = D.SLOPE_FC) {
  const X0 = 46, W = 496, Y0 = 16, H = 150, lx = f => X0 + (Math.log10(f) - 1) / (Math.log10(20000) - 1) * W, ly = d => Y0 + Math.min(1, Math.max(0, -d / 48)) * H;
  const o = [`<rect x="${X0}" y="${Y0}" width="${W}" height="${H}" fill="#060606" stroke="${LINE}"/>`];
  for (const d of [0, -12, -24, -36, -48]) o.push(`<line x1="${X0}" y1="${ly(d)}" x2="${X0 + W}" y2="${ly(d)}" stroke="#151515"/>`, text(X0 - 6, ly(d) + 3, d + ' dB', { size: 9, fill: FAINT, anchor: 'end' }));
  for (const f of [10, 100, 1000, 10000]) o.push(`<line x1="${lx(f)}" y1="${Y0}" x2="${lx(f)}" y2="${Y0 + H}" stroke="#151515"/>`, text(lx(f), Y0 + H + 13, f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz', { size: 9, fill: FAINT, anchor: 'middle' }));
  let p = '';
  for (let i = 0; i <= 120; i++) { const f = 10 * 2000 ** (i / 120); p += (i ? 'L' : 'M') + lx(f).toFixed(1) + ' ' + ly(D.db(D.hpGain(f, fc))).toFixed(1); }
  o.push(`<path d="${p}" fill="none" stroke="${BLUE}" stroke-width="1.4" opacity=".6"/>`, text(lx(fc) - 8, ly(-3) - 4, 'corner ' + fc + ' Hz (−3 dB)', { size: 9, fill: BLUE, anchor: 'end' }));
  if (m && fin(m.lo) && fin(m.hi)) {
    for (const [f, d, dx, dy, anchor] of [[D.SLOPE_LO, m.lo, 8, 14, 'start'], [D.SLOPE_HI, m.hi, -8, -7, 'end'], [D.SLOPE_PASS, m.pass, 0, 16, 'middle']]) if (fin(d)) {
      o.push(`<circle cx="${lx(f)}" cy="${ly(d)}" r="4.5" fill="${C}"/>`, text(lx(f) + dx, ly(d) + dy, `${d.toFixed(1)} dB at ${f} Hz`, { size: 10, fill: INK, anchor }));
    }
    o.push(`<path d="M${lx(D.SLOPE_LO)} ${ly(m.lo)} L${lx(D.SLOPE_HI)} ${ly(m.hi)}" stroke="${C}" stroke-width="2"/>`);
    o.push(text(X0 + W - 6, Y0 + H - 8, `one octave up: ${m.slope >= 0 ? '+' : ''}${m.slope.toFixed(2)} dB`, { size: 11, fill: C, anchor: 'end' }));
  } else o.push(text(X0 + W - 6, Y0 + H - 8, 'blue: the textbook. run yours to measure it', { size: 10, fill: FAINT, anchor: 'end' }));
  return svg(196, o.join(''));
}

/** a jack's volts against what reaches the pin: the window the pin survives is shaded */
export function mapFig(fn) {
  const X0 = 40, W = 500, Y0 = 12, H = 150, lx = v => X0 + (v + 12) / 24 * W, ly = v => Y0 + (6 - v) / 9 * H;
  const o = [`<rect x="${X0}" y="${Y0}" width="${W}" height="${H}" fill="#060606" stroke="${LINE}"/>`,
    `<rect x="${X0}" y="${ly(3.3)}" width="${W}" height="${ly(0) - ly(3.3)}" fill="${GOOD}" opacity=".13"/>`,
    text(X0 + 6, ly(3.3) + 12, 'what the pin survives: 0 to 3.3 V', { size: 9.5, fill: GOOD })];
  for (const v of [-10, -5, 0, 5, 10]) o.push(`<line x1="${lx(v)}" y1="${Y0}" x2="${lx(v)}" y2="${Y0 + H}" stroke="${Math.abs(v) === 5 ? '#2a2a2a' : '#141414'}"/>`, text(lx(v), Y0 + H + 13, (v > 0 ? '+' : '') + v + ' V', { size: 9, fill: FAINT, anchor: 'middle' }));
  for (const v of [0, 3.3]) o.push(text(X0 - 5, ly(v) + 3, v, { size: 9, fill: FAINT, anchor: 'end' }));
  o.push(text(X0 + W / 2, Y0 + H + 26, 'on the jack', { size: 9, fill: FAINT, anchor: 'middle' }));
  if (typeof fn === 'function') {
    let p = '', n = 0;
    for (let v = -12; v <= 12.001; v += 0.5) { let y; try { y = fn(v); } catch (e) { y = NaN; } if (!fin(y)) continue; p += (n++ ? 'L' : 'M') + lx(v).toFixed(1) + ' ' + ly(Math.max(-3, Math.min(6, y))).toFixed(1); }
    if (p) o.push(`<path d="${p}" fill="none" stroke="${C}" stroke-width="2.4"/>`);
    for (const v of [-5, 0, 5]) { let y; try { y = fn(v); } catch (e) { y = NaN; } if (fin(y) && y > -3 && y < 6) o.push(`<circle cx="${lx(v)}" cy="${ly(y)}" r="4" fill="${C}"/>`, text(lx(v) + 7, ly(y) - 6, y.toFixed(2) + ' V', { size: 10, fill: INK })); }
  }
  return svg(196, o.join(''));
}

/** how far out of tune each semitone is, in cents: straight from the paper formula, and with the learner's calibration */
export function tuneFig(before, after) {
  const X0 = 46, W = 496, Y0 = 12, H = 150, R = 140, lx = k => X0 + k / (before.length - 1) * W, ly = c => Y0 + (R - Math.max(-R, Math.min(R, c))) / (2 * R) * H;
  const o = [`<rect x="${X0}" y="${Y0}" width="${W}" height="${H}" fill="#060606" stroke="${LINE}"/>`];
  for (const c of [-100, 0, 100]) o.push(`<line x1="${X0}" y1="${ly(c)}" x2="${X0 + W}" y2="${ly(c)}" stroke="${c ? '#151515' : '#2a2a2a'}"/>`, text(X0 - 5, ly(c) + 3, (c > 0 ? '+' : '') + c + ' ¢', { size: 9, fill: FAINT, anchor: 'end' }));
  for (let k = 0; k < before.length; k += 12) o.push(text(lx(k), Y0 + H + 13, k / 12 + ' V', { size: 9, fill: FAINT, anchor: 'middle' }));
  const path = list => list.map((c, k) => (fin(c) ? (k ? 'L' : 'M') + lx(k).toFixed(1) + ' ' + ly(c).toFixed(1) : '')).join('');
  o.push(`<path d="${path(before)}" fill="none" stroke="${BLUE}" stroke-width="1.6"/>`, text(X0 + 8, Y0 + 14, 'blue: the paper formula on real parts (100 ¢ is a whole semitone)', { size: 9.5, fill: BLUE }));
  if (after && after.some(fin)) o.push(`<path d="${path(after)}" fill="none" stroke="${C}" stroke-width="2"/>`, text(X0 + 8, Y0 + H - 8, `orange: yours. worst note: ${D.worst(after).toFixed(1)} ¢`, { size: 10.5, fill: C }));
  return svg(184, o.join(''));
}

/** a LiPo's resting voltage against how full it is; dots are the firmware's table, the line is the learner's function */
export function socFig(fn) {
  const X0 = 40, W = 500, Y0 = 12, H = 150, lx = mv => X0 + (mv - 3250) / 1000 * W, ly = p => Y0 + (100 - p) / 100 * H;
  const o = [`<rect x="${X0}" y="${Y0}" width="${W}" height="${H}" fill="#060606" stroke="${LINE}"/>`];
  for (const mv of [3300, 3500, 3700, 3900, 4100]) o.push(`<line x1="${lx(mv)}" y1="${Y0}" x2="${lx(mv)}" y2="${Y0 + H}" stroke="#141414"/>`, text(lx(mv), Y0 + H + 13, (mv / 1000).toFixed(1) + ' V', { size: 9, fill: FAINT, anchor: 'middle' }));
  for (const p of [0, 50, 100]) o.push(text(X0 - 5, ly(p) + 3, p + '%', { size: 9, fill: FAINT, anchor: 'end' }));
  if (typeof fn === 'function') {
    let p = '', n = 0;
    for (let mv = 3250; mv <= 4250; mv += 10) { let y; try { y = fn(mv); } catch (e) { y = NaN; } if (!fin(y)) continue; p += (n++ ? 'L' : 'M') + lx(mv).toFixed(1) + ' ' + ly(Math.max(0, Math.min(100, y))).toFixed(1); }
    if (p) o.push(`<path d="${p}" fill="none" stroke="${C}" stroke-width="2.2"/>`);
  }
  for (const [mv, p] of D.SOC) o.push(`<circle cx="${lx(mv)}" cy="${ly(p)}" r="3.2" fill="${INK}"/>`);
  o.push(text(lx(3780) + 10, ly(40) + 16, 'flat in the middle: 0.1 V is 30% of the charge', { size: 9.5, fill: DIM }));
  return svg(184, o.join(''));
}

/** who drinks what: one bar per consumer, and how long the cell lasts */
export function budgetFig(parts, total, mAh) {
  const list = Object.entries(parts).filter(([, v]) => fin(v) && v >= 0), sum = list.reduce((s, [, v]) => s + v, 0) || 1;
  const cols = [C, GOLD, BLUE, GOOD, '#c9a46a', '#b89ce0', DIM];
  const o = [];
  let x = 14;
  list.forEach(([k, v], i) => {
    const w = v / sum * 532;
    o.push(`<rect x="${x.toFixed(1)}" y="16" width="${Math.max(0, w - 1).toFixed(1)}" height="30" fill="${cols[i % cols.length]}" opacity=".85"/>`);
    o.push(text(14 + (i % 3) * 180, 66 + Math.floor(i / 3) * 16, `■ ${k}: ${+v.toFixed(1)} mA`, { size: 10.5, fill: cols[i % cols.length] }));
    x += w;
  });
  const y = 74 + Math.ceil(list.length / 3) * 16;
  o.push(text(14, y, fin(total) && total > 0 ? `your total(): ${+total.toFixed(1)} mA${fin(mAh) ? ` · a ${mAh} mAh cell lasts about ${(mAh / total).toFixed(1)} hours` : ''}` : 'add them up in total()', { size: 11.5, fill: INK }));
  return svg(y + 12, o.join(''));
}

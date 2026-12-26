// amps: a small drawer for circuit diagrams. schem({ title, w, h, parts }) gives a function(host). One unit is 20 pixels.
// Parts are arrays: ['w', x, y, x, y, ...] a wire, ['r', x, y, 'v', 'name'] a resistor two units long around x,y, and so on.
// A last item '!' draws the part in the signal colour.
import { h } from '../../core/ww.js';
import { svg } from '../../core/fig.js';
const U = 20;
export const schem = d => host => {
  const g = svg('svg', { viewBox: `0 0 ${(d.w || 23) * U} ${(d.h || 10) * U}`, class: 'amps-schem', role: 'img', 'aria-label': d.title });
  for (const raw of d.parts) {
    const hot = raw[raw.length - 1] === '!', p = hot ? raw.slice(0, -1) : raw, [k, x, y, a, b] = p, G = svg('g', { class: hot ? 'hot' : '' }), P = v => v * U;
    const line = (...q) => G.append(svg('path', { d: 'M' + q.reduce((s, v, i) => s + (i ? (i % 2 ? ' ' : 'L') : '') + P(v), '') }));
    const box = (x, y, w, h, cls = '') => G.append(svg('rect', { x: P(x), y: P(y), width: P(w), height: P(h), class: cls }));
    const text = (x, y, s, cls = '') => String(s || '').split('\n').forEach((t, i) => G.append(svg('text', { x: P(x), y: P(y) + 4 + i * 13, class: cls }, t)));
    const bumps = (x, y, n, side) => G.append(svg('path', { d: `M${P(x)} ${P(y)}` + `a${U / 2} ${U / 2} 0 0 ${side > 0 ? 1 : 0} 0 ${U}`.repeat(n) }));
    const arrow = (x, y, dx, dy) => { const l = Math.hypot(dx, dy), u = dx / l * 0.38, v = dy / l * 0.38; G.append(svg('path', { class: 'fill', d: `M${P(x + u)} ${P(y + v)}L${P(x - v * 0.6)} ${P(y + u * 0.6)}L${P(x + v * 0.6)} ${P(y - u * 0.6)}Z` })); };
    const v = a === 'v';
    if (k === 'w') line(...p.slice(1));
    else if (k === 'dot') box(x - 0.13, y - 0.13, 0.26, 0.26, 'fill');
    else if (k === 't') text(x, y, a, b);
    else if (k === 'r') { v ? (line(x, y - 1, x, y - 0.7, ), line(x, y + 0.7, x, y + 1), box(x - 0.25, y - 0.7, 0.5, 1.4), text(x + 0.45, y, b)) : (line(x - 1, y, x - 0.7, y), line(x + 0.7, y, x + 1, y), box(x - 0.7, y - 0.25, 1.4, 0.5), text(x, y - 0.65, b, 'mid')); }
    else if (k === 'c') { v ? (line(x, y - 1, x, y - 0.15), line(x, y + 0.15, x, y + 1), line(x - 0.5, y - 0.15, x + 0.5, y - 0.15), line(x - 0.5, y + 0.15, x + 0.5, y + 0.15), text(x + 0.7, y, b)) : (line(x - 1, y, x - 0.15, y), line(x + 0.15, y, x + 1, y), line(x - 0.15, y - 0.5, x - 0.15, y + 0.5), line(x + 0.15, y - 0.5, x + 0.15, y + 0.5), text(x, y - 0.9, b, 'mid')); }
    else if (k === 'l') { bumps(x, y - 1, 2, 1); text(x + 0.8, y, b); }
    else if (k === 'd') { const s = a === 'up' ? -1 : 1; line(x, y - 1, x, y + 1); G.append(svg('path', { class: 'fill', d: `M${P(x - 0.4)} ${P(y - 0.35 * s)}L${P(x + 0.4)} ${P(y - 0.35 * s)}L${P(x)} ${P(y + 0.35 * s)}Z` })); line(x - 0.4, y + 0.35 * s, x + 0.4, y + 0.35 * s); text(x + 0.7, y, b); }
    else if (k === 'npn' || k === 'pnp') {                          // leads: base x-1.5 (or x+1.5 mirrored), top and bottom at x
      const m = b === 'mirror' ? -1 : 1, bx = x - 0.7 * m; line(x - 1.5 * m, y, bx, y); line(bx, y - 0.6, bx, y + 0.6);
      line(bx, y - 0.25, x, y - 0.7, x, y - 1.5); line(bx, y + 0.25, x, y + 0.7, x, y + 1.5);
      if (k === 'npn') arrow(x - 0.3 * m, y + 0.51, 0.7 * m, 0.45); else arrow(x - 0.4 * m, y - 0.44, -0.7 * m, 0.45);
      text(x + 0.4 * m, y, a, m < 0 ? 'end' : '');
    } else if (k === 'triode' || k === 'pentode') {                 // leads: grid x-1.5 (or mirrored), plate up, cathode down, screen on the other side
      const m = b === 'mirror' ? -1 : 1; G.append(svg('circle', { cx: P(x), cy: P(y), r: P(1.05) }));
      line(x, y - 1.5, x, y - 0.6); line(x - 0.5, y - 0.6, x + 0.5, y - 0.6); line(x - 0.5, y + 0.6, x + 0.5, y + 0.6); line(x, y + 0.6, x, y + 1.5);
      const mesh = yy => { for (const q of [-0.5, -0.12, 0.26]) line(x + q, y + yy, x + q + 0.24, y + yy); };
      mesh(k === 'triode' ? 0 : 0.25); line(x - 1.5 * m, k === 'triode' ? y : y + 0.25, x - 0.5 * m, k === 'triode' ? y : y + 0.25);
      if (k === 'pentode') { mesh(-0.15); line(x + 0.5 * m, y - 0.15, x + 1.5 * m, y - 0.15); }
      text(x + 1.2 * m, y + 0.75, a, m < 0 ? 'end' : '');
    } else if (k === 'tx') { bumps(x - 0.5, y - 2, 4, 1); bumps(x + 0.5, y - 2, 4, 0); line(x - 0.07 + 0, y - 2, x - 0.07, y + 2); line(x + 0.07, y - 2, x + 0.07, y + 2); text(x, y - 2.5, a, 'mid'); }
    else if (k === 'spk') { line(x, y - 1, x, y - 0.4); line(x, y + 0.4, x, y + 1); box(x - 0.2, y - 0.4, 0.4, 0.8); line(x + 0.2, y - 0.4, x + 0.8, y - 0.9, x + 0.8, y + 0.9, x + 0.2, y + 0.4); text(x + 1.1, y, a); }
    else if (k === 'gnd') { line(x, y, x, y + 0.4); line(x - 0.45, y + 0.4, x + 0.45, y + 0.4); line(x - 0.25, y + 0.6, x + 0.25, y + 0.6); }
    else if (k === 'src') { G.append(svg('circle', { cx: P(x), cy: P(y), r: P(0.6) })); line(x, y - 1, x, y - 0.6); line(x, y + 0.6, x, y + 1); text(x, y, '~', 'mid'); text(x - 0.9, y, a, 'end'); }
    else if (k === 'cur') { G.append(svg('circle', { cx: P(x), cy: P(y), r: P(0.6) })); line(x, y - 1, x, y - 0.6); line(x, y + 0.6, x, y + 1); line(x, y - 0.35, x, y + 0.1); arrow(x, y + 0.05, 0, 1); text(x + 0.9, y, a); }
    else if (k === 'box') { box(x, y, a, b); text(x + a / 2, y + b / 2, p[5], 'mid'); }
    g.append(G);
  }
  host.append(h('figure', { class: 'fig' }, h('figcaption', {}, d.title), h('div', { class: 'fig-box' }, g), d.say ? h('div', { class: 'fig-say' }, d.say) : null));
};

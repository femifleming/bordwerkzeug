// The network as it is, seen from above: left what has been playing, right a candidate. Both sides are read by the
// same weights, so the picture is a mirror; only what runs through it differs. In the middle the two meet.
import { H, E } from './net.js';

export class NetView {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.loss = []; new ResizeObserver(() => this.draw()).observe(canvas); }
  colours() { const s = getComputedStyle(document.body), v = (n) => s.getPropertyValue('--' + n).trim(); this.k = { bg: v('c'), ink: v('ink'), dim: v('dimink'), hot: v('orange'), field: v('a') }; }
  show(net, reader, x) { this.net = net; this.r = reader; this.x = x; }
  note(loss) { this.loss.push(loss); if (this.loss.length > 600) this.loss = this.loss.filter((_, i) => i % 2); }
  draw() {
    const { c, g, net, x } = this, d = devicePixelRatio || 1, W = c.clientWidth, HH = c.clientHeight; if (!W || !HH) return; if (!this.k) this.colours();
    if (c.width !== Math.round(W * d) || c.height !== Math.round(HH * d)) { c.width = Math.round(W * d); c.height = Math.round(HH * d); }
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = this.k.bg; g.fillRect(0, 0, W, HH); if (!net || !x) return;
    const curve = Math.min(54, HH * 0.16), h = HH - curve - 34, top = 24, mid = W / 2, at = net.at, w = net.w, F = net.F;
    const A = net.encode(x.a, net.A), B = net.encode(x.b, net.B), z = net.join(A.e, B.e), p = 1 / (1 + Math.exp(-z));
    const yi = (i) => top + ((i + 0.5) / F) * h, yh = (j) => top + ((j + 0.5) / H) * h, ye = (i) => top + h * 0.14 + ((i + 0.5) / E) * h * 0.72;
    const X = [Math.max(110, mid * 0.3), mid * 0.62, mid * 0.86]; // of the left side; the right is W - x
    const bins = new Map(); // lines in few strokes: by sign and strength
    const line = (v, x1, y1, x2, y2) => { const s = Math.min(5, Math.floor(Math.abs(v) * 6)); if (!s) return; const k = (v > 0 ? 8 : 0) + s; let b = bins.get(k); if (!b) bins.set(k, b = []); b.push(x1, y1, x2, y2); };
    const names = [];
    [[A, x.a, (q) => q], [B, x.b, (q) => W - q]].forEach(([s, input, m], side) => {
      for (let n = 0; n < input.length; n += 2) for (let j = 0; j < H; j++) line(w[input[n] * H + j] * input[n + 1] * 0.9, m(X[0]), yi(input[n]), m(X[1]), yh(j));
      for (let j = 0; j < H; j++) for (let i = 0; i < E; i++) line(w[at.W2 + i * H + j] * s.h[j] * 1.1, m(X[1]), yh(j), m(X[2]), ye(i));
      for (let i = 0; i < E; i++) line(w[at.m + i] * A.e[i] * B.e[i] + (side ? w[at.q + i] * B.e[i] : 0), m(X[2]), ye(i), mid, top + h / 2);
      const strong = []; for (let n = 0; n < input.length; n += 2) strong.push([Math.abs(input[n + 1]), input[n]]);
      names.push(strong.filter(([, i]) => !['artist', 'label'].includes(this.r.names[i])).sort((a, b) => b[0] - a[0]).slice(0, 9).map((q) => q[1]).sort((a, b) => a - b));
    });
    for (const [k, b] of bins) { const s = k & 7; g.strokeStyle = k & 8 ? this.k.hot : this.k.dim; g.globalAlpha = 0.07 + s * 0.13; g.lineWidth = 0.4 + s * 0.22; g.beginPath(); for (let i = 0; i < b.length; i += 4) { g.moveTo(b[i], b[i + 1]); g.lineTo(b[i + 2], b[i + 3]); } g.stroke(); }
    g.globalAlpha = 1;
    const disc = (q, y, r, fill, line) => { g.beginPath(); g.arc(q, y, Math.max(0, r), 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = 1; g.stroke(); } };
    const node = (q, y, v, r) => { disc(q, y, r - 0.5, this.k.bg, this.k.dim); disc(q, y, Math.abs(v) * (r - 1), v > 0 ? this.k.hot : this.k.ink); };
    const r1 = Math.max(2, Math.min(6, h / H / 2 - 1)), r2 = Math.max(3, Math.min(9, (h * 0.72) / E / 2 - 2));
    g.font = '9px Plex, monospace'; g.textBaseline = 'middle';
    [[A, x.a, (q) => q], [B, x.b, (q) => W - q]].forEach(([s, input, m], side) => {
      g.fillStyle = this.k.field; g.fillRect(m(X[0]) - 3, top, 6, h); g.fillStyle = this.k.ink; for (let n = 0; n < input.length; n += 2) { const l = 2 + Math.abs(input[n + 1]) * 9; g.fillRect(side ? m(X[0]) - 3 : m(X[0]) + 3 - l, yi(input[n]) - 1, l, 2); }
      for (let j = 0; j < H; j++) node(m(X[1]), yh(j), s.h[j], r1); for (let i = 0; i < E; i++) node(m(X[2]), ye(i), s.e[i], r2);
      let y = top; g.fillStyle = this.k.dim; g.textAlign = side ? 'left' : 'right'; for (const i of names[side]) { y = Math.max(y + 11, yi(i)); g.fillText(this.r.names[i], m(X[0] - 14), y); }
    });
    // the answer: a circle that fills from its middle
    const R = Math.min(30, mid * 0.09); disc(mid, top + h / 2, R - 0.5, this.k.bg, this.k.ink); disc(mid, top + h / 2, R * Math.sqrt(p) - 2, this.k.hot);
    g.fillStyle = this.k.ink; g.textAlign = 'center'; g.font = '13px Plex, monospace'; g.fillText(Math.round(p * 100) + ' %', mid, top + h / 2 + R + 13);
    g.font = '9px Plex, monospace'; g.fillStyle = this.k.dim; g.fillText(x.y === undefined ? 'goes together' : x.y ? 'did follow' : 'did not follow', mid, top + h / 2 - R - 10);
    g.fillText('what has been playing', X[1], 11); g.fillText(x.y === undefined ? 'could come next' : 'an example', W - X[1], 11);
    // the error while learning, now in the middle and older outwards, on both sides
    const L = this.loss, base = HH - 4; if (L.length > 1) { const hi = Math.max(...L), lo = Math.min(...L) * 0.9, n = L.length, wide = mid - 14; for (const sgn of [-1, 1]) { g.beginPath(); for (let i = 0; i < n; i++) { const q = mid + sgn * (1 - i / (n - 1)) * wide, y = base - ((L[i] - lo) / Math.max(1e-6, hi - lo)) * curve; i ? g.lineTo(q, y) : g.moveTo(q, y); } g.strokeStyle = this.k.hot; g.lineWidth = 1.2; g.stroke(); } g.textAlign = 'right'; g.fillText('error ' + L.at(-1).toFixed(3), W - 6, base - curve - 2); g.textAlign = 'center'; }
  }
}

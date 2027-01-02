// The map: an archipelago. Every song a point, the group it lives in an island, hills where it is played most. WebGL draws land and points, a 2d canvas on top the words, the boat and the marks.
import { S, D, save, songMenu, menu, playList, addPlaylist, clock, song } from './app.js';
import { hooks } from './pages.js';
import { el, clear, row, toast, spaced, motion } from './fx.js';
import { style } from './ui.js';
import { artImg, listen, sounding } from './sound.js';
import { CONNECTORS, hubsOf, layout, walk, leanOf, heightOf } from './map-layout.js';
import { LAND } from './earth.js';

const set = () => (D().set.map ||= { w: { genre: 4, bpm: 2, label: 1 }, colour: 'genre', path: true });
let trip = null, last = -1, V = null, kinds = [], H = [], lay = null, from = null, t0 = 0, dur = 0, job = 0, worker = null, sig = '', songs = [], at = new Map(), grid = new Map(), view = { k: 0.3, x: 0, y: 0 }, fly = null, raf = 0, dirty = true, level = 0,
  hover = -1, focus = -1, lassoOn = false, lasso = null, picked = [], walked = [], labels = [], isle = new Uint8Array(0);
const art = new Map(), CELL = 24;

// ---- arranging ------------------------------------------------------------------------------------------------------
function arrange(force) {
  const next = hubsOf(S.songs, set().w), key = S.songs.length + next.map((k) => k.id + k.w + k.names.length + k.of.reduce((n, v, i) => (n * 31 + v + i) | 0, 7)).join();
  if (!force && key === sig && songs === S.songs) return;
  sig = key; const me = ++job, list = S.songs, lean = leanOf(list), height = heightOf(list); V.busy.textContent = 'arranging';
  const done = (r) => {
    if (me !== job) return;
    const now = lay && songs === list ? current() : null;
    songs = list; at = new Map(list.map((s, i) => [s.id, i])); kinds = next; H = []; next.forEach((k) => k.names.forEach((name, i) => H.push({ k, i, name, n: k.count[i] }))); lay = r; isle = new Uint8Array(H.length); for (const d of r.dom) if (d >= 0) isle[d] = 1; walked = []; picked = []; trip = null; last = -1; hover = -1; if (focus >= list.length) focus = -1;
    document.fonts.load('12px Hack').then(kick);
    grid = new Map(); for (let i = 0; i < r.x.length; i++) { const c = cell(r.x[i], r.y[i]); let a = grid.get(c); if (!a) grid.set(c, (a = [])); a.push(i); }
    from = now || { x: r.x.map((v) => v * 0.05), y: r.y.map((v) => v * 0.05), hx: r.hx.map((v) => v * 0.05), hy: r.hy.map((v) => v * 0.05) };
    t0 = performance.now(); dur = motion() ? 900 : 0; upload(); V.busy.textContent = ''; kick();
    if (S.arg && at.has(S.arg)) { flyTo(at.get(S.arg)); S.arg = undefined; } else if (at.has(song()?.id)) { if (!now) { const [w, h] = size(), k = fit(); view = { k, x: w / 2 - box()[0] * k, y: h / 2 - box()[1] * k }; } flyTo(at.get(song().id)); } else if (!now) { const [w, h] = size(), k = fit(); fly = null; view = { k, x: w / 2 - box()[0] * k, y: h / 2 - box()[1] * k }; }
  };
  try {
    if (!worker) { worker = new Worker('/js/map-layout.js', { type: 'module' }); }
    worker.onmessage = (e) => done(e.data); worker.onerror = () => { worker = null; done(layout(list.length, next, lean, height)); };
    worker.postMessage({ job: me, n: list.length, kinds: next, lean, height });
  } catch { done(layout(list.length, next, lean, height)); }
}
const mixed = () => { const t = dur ? Math.min(1, (performance.now() - t0) / dur) : 1; return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
function current() { const t = mixed(), m = (a, b) => (a.length === b.length ? b.map((v, i) => a[i] + (v - a[i]) * t) : b.slice()); return { x: m(from.x, lay.x), y: m(from.y, lay.y), hx: m(from.hx, lay.hx), hy: m(from.hy, lay.hy) }; }
const cell = (x, y) => ((Math.floor(x / CELL) + 2048) << 12) | (Math.floor(y / CELL) + 2048);

// ---- colours ---------------------------------------------------------------------------------------------------------
const isVista = () => document.body.classList.contains('vista');
const rgbOf = (h, s, l) => { const f = (n) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
function colourer() {
  const dark = document.body.dataset.theme !== 'light', k = kinds.find((x) => x.id === set().colour) || kinds[0], grey = dark ? [0.55, 0.53, 0.5] : [0.35, 0.33, 0.3];
  if (!k) return { of: () => grey, hub: () => grey };
  const tone = (i) => (i < 0 ? grey : rgbOf(k.ordered ? 0.62 - (0.62 * i) / Math.max(1, k.names.length - 1) : (0.09 + i * 0.381966) % 1, 0.62, isVista() ? 0.5 : dark ? 0.63 : 0.38));
  return { of: (s) => tone(k.of[s]), hub: (h) => (H[h].k === k ? tone(H[h].i) : grey) };
}
const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255))},${a})`;

// ---- webgl -----------------------------------------------------------------------------------------------------------
let gl = null, prog, U = {}, bufPts, sea = null;
function initGl(canvas) {
  gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true }); if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a,b; attribute vec3 c; uniform float t,size; uniform vec4 v; varying vec3 col; void main(){ gl_Position=vec4(mix(a,b,t)*v.xy+v.zw,0.,1.); gl_PointSize=size; col=c; }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision mediump float; uniform float alpha, orb; varying vec3 col;
    void main(){ if (orb < .5) { gl_FragColor=vec4(col*alpha,alpha); return; }
      vec2 q=gl_PointCoord*2.-1.; float r=length(q), a=alpha*(1.-smoothstep(.8,1.,r)); vec3 c=mix(col*1.15,col*.55,smoothstep(.2,1.,r)); c=mix(c,vec3(1),.7*(1.-smoothstep(.1,.6,length(q-vec2(0,-.45))))); gl_FragColor=vec4(min(c,1.)*a,a); }`));
  ['a', 'b', 'c'].forEach((n, i) => gl.bindAttribLocation(prog, i, n)); gl.linkProgram(prog); gl.useProgram(prog);
  for (const n of ['t', 'size', 'v', 'alpha', 'orb']) U[n] = gl.getUniformLocation(prog, n);
  for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); bufPts = gl.createBuffer();
  // the land: red of the picture is land, green how high; the coast and every fifth of the height get a line
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 q; uniform vec4 v, box; varying vec2 uv; void main(){ uv=q; gl_Position=vec4((box.xy+q*box.zw)*v.xy+v.zw,0.,1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `precision mediump float; uniform sampler2D map; uniform vec3 ink; uniform float alpha, px; varying vec2 uv;
    void main(){ vec4 m=texture2D(map,uv); float e=clamp(px,.012,.19), land=smoothstep(.2-e,.2+e,m.r), h=m.g*land, f=fract(h*5.);
      float coast=land*(1.-smoothstep(0.,e*3.,m.r-.2)), line=land*step(.2,h)*(1.-smoothstep(0.,.05,min(f,1.-f)));
      float a=(land*(.13+h*.16)+coast*.55+line*.16)*alpha; gl_FragColor=vec4(ink*a,a); }`));
  gl.bindAttribLocation(p, 0, 'q'); gl.linkProgram(p);
  sea = { p, U: Object.fromEntries(['v', 'box', 'map', 'ink', 'alpha', 'px'].map((n) => [n, gl.getUniformLocation(p, n)])), quad: gl.createBuffer(), tex: gl.createTexture(), on: false };
  gl.bindBuffer(gl.ARRAY_BUFFER, sea.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.useProgram(prog);
}
const rgb = (hex) => { const h = hex.replace('#', ''), v = h.length === 3 ? h.split('').map((c) => c + c) : h.match(/../g) || ['cc', 'cc', 'cc']; return v.slice(0, 3).map((x) => parseInt(x, 16) / 255); };
function upload() {
  if (!gl) return;
  const n = lay.x.length, col = colourer(), pts = new Float32Array(n * 7);
  const put = (d, o, s, c) => { d[o] = from.x[s] ?? 0; d[o + 1] = from.y[s] ?? 0; d[o + 2] = lay.x[s]; d[o + 3] = lay.y[s]; d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; };
  for (let s = 0; s < n; s++) put(pts, s * 7, s, col.of(s));
  gl.bindBuffer(gl.ARRAY_BUFFER, bufPts); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  sea.on = !!lay.land;
  if (lay.land) { gl.bindTexture(gl.TEXTURE_2D, sea.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lay.land.N, lay.land.N, 0, gl.RGBA, gl.UNSIGNED_BYTE, lay.land.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  dirty = true;
}
const point = () => Math.max(1.6, Math.min(14, view.k * lay.gap * 0.55));
function paintGl(w, h, dpr) {
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (!lay) return;
  gl.uniform1f(U.t, mixed()); gl.uniform4f(U.v, (2 * view.k) / w, (-2 * view.k) / h, (2 * view.x) / w - 1, 1 - (2 * view.y) / h); gl.uniform1f(U.size, point() * dpr);
  const bind = (b) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 8); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 16); };
  if (sea.on) {
    const L = lay.land, u = sea.U; gl.useProgram(sea.p); gl.bindBuffer(gl.ARRAY_BUFFER, sea.quad); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.uniform4f(u.v, (2 * view.k) / w, (-2 * view.k) / h, (2 * view.x) / w - 1, 1 - (2 * view.y) / h); gl.uniform4f(u.box, L.x0, L.y0, L.size, L.size);
    gl.uniform3f(u.ink, ...rgb(getComputedStyle(document.body).getPropertyValue(isVista() ? '--orange' : '--ink').trim() || '#e9e5dc')); gl.uniform1f(u.alpha, mixed()); gl.uniform1f(u.px, (0.6 * L.N) / (L.size * view.k)); gl.uniform1i(u.map, 0);
    gl.bindTexture(gl.TEXTURE_2D, sea.tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.useProgram(prog);
  }
  bind(bufPts); gl.uniform1f(U.alpha, 0.92); gl.uniform1f(U.orb, +isVista()); gl.drawArrays(gl.POINTS, 0, lay.x.length);
}

// ---- words and marks on top --------------------------------------------------------------------------------------------
const sx = (x) => x * view.k + view.x, sy = (y) => y * view.k + view.y;
function paintTop(g, w, h) {
  g.clearRect(0, 0, w, h); labels = []; if (!lay) return;
  const P = dur && mixed() < 1 ? current() : lay, cs = getComputedStyle(document.body), ink = cs.getPropertyValue('--ink').trim() || '#e9e5dc', orange = cs.getPropertyValue('--orange').trim() || '#f2a71d', back = cs.getPropertyValue('--c').trim() || '#0d0d0c', vista = isVista(), mono = vista ? cs.getPropertyValue('--sans').trim() : 'Hack, monospace', col = colourer(), pick = vista ? orange : ink, onPick = vista ? '#ffffff' : back; // the vista skin: its own font, a blue chosen song
  const on = (x, y, m = 40) => x > -m && y > -m && x < w + m && y < h + m;
  const tag = (text, x, y, size = 11, fill = back, colour = ink, centre = true) => { g.font = `400 ${size}px ${mono}`; const tw = g.measureText(text).width + 10, r = [centre ? x - tw / 2 : x, y - size * 0.8, tw, size * 1.6]; g.globalAlpha = vista ? 1 : 0.82; g.fillStyle = fill; g.fillRect(...r); g.globalAlpha = 1; g.fillStyle = colour; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, r[0] + 5, y + 0.5); return r; };
  // arranged by country: the earth under the songs, fading in while they travel to it
  if (lay.earth) { const e = lay.earth / 2; g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1; g.beginPath(); for (const r of LAND) { g.moveTo(sx(r[0] * e), sy(-r[1] * e)); for (let i = 2; i < r.length; i += 2) g.lineTo(sx(r[i] * e), sy(-r[i + 1] * e)); g.closePath(); }
    const k = dur ? mixed() : 1; g.globalAlpha = 0.05 * k; g.fill(); g.globalAlpha = 0.3 * k; g.stroke(); g.globalAlpha = 1; }
  // the web between the hubs, fading as one gets closer
  const near = Math.min(1, view.k * lay.gap / 14);
  if (near < 1) { g.strokeStyle = ink; g.lineWidth = 0.6; g.globalAlpha = 0.1 * (1 - near); g.setLineDash([2, 6]); g.beginPath(); for (const [a, b] of lay.edges) { g.moveTo(sx(P.hx[a]), sy(P.hy[a])); g.lineTo(sx(P.hx[b]), sy(P.hy[b])); } g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
  // hub names, the biggest first, none over another
  const taken = [];
  for (const i of [...H.keys()].sort((a, b) => H[b].k.w * H[b].n - H[a].k.w * H[a].n)) {
    const x = sx(P.hx[i]), y = sy(P.hy[i]); if (!on(x, y) || (!isle[i] && view.k * lay.gap < 9)) continue;
    const size = Math.round(Math.max(10, Math.min(20, 8 + Math.sqrt(H[i].n) * 0.16 + view.k * 2)));
    g.font = `400 ${size}px ${mono}`; const text = String(H[i].name).toLowerCase().slice(0, 28), tw = g.measureText(text).width, r = [x - tw / 2 - 8, y - size, tw + 16, size * 2];
    if (taken.some((o) => r[0] < o[0] + o[2] && o[0] < r[0] + r[2] && r[1] < o[1] + o[3] && o[1] < r[1] + r[3])) continue;
    taken.push(r); labels.push({ h: i, r }); const b = tag(text, x, y, size); g.fillStyle = css(col.hub(i)); g.fillRect(b[0], b[1] + b[3], b[2], 2);
    if (taken.length >= 70) break;
  }
  // song titles once there is room for them
  if (view.k * lay.gap > 34 && mixed() === 1) {
    let count = 0; const x0 = -view.x / view.k, y0 = -view.y / view.k, x1 = (w - view.x) / view.k, y1 = (h - view.y) / view.k, room = view.k * lay.gap;
    g.font = `400 10px ${mono}`; g.textAlign = 'center'; g.fillStyle = ink;
    for (let cx = Math.floor(x0 / CELL); cx <= x1 / CELL && count < 220; cx++) for (let cy = Math.floor(y0 / CELL); cy <= y1 / CELL && count < 220; cy++) for (const s of grid.get(((cx + 2048) << 12) | (cy + 2048)) || []) { count++; g.fillText(songs[s].t.slice(0, Math.max(6, Math.floor(room / 6))), sx(lay.x[s]), sy(lay.y[s]) + point() / 2 + 8); }
  }
  // the boat: where the music is, sailing to the next song
  const boat = (x, y, d) => { g.fillStyle = ink; g.beginPath(); g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.lineTo(x + 4.5, y + 3.5); g.lineTo(x - 4.5, y + 3.5); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x - d, y - 1); g.lineTo(x - d, y - 13); g.lineTo(x + 6 * d, y - 1); g.closePath(); g.fillStyle = orange; g.fill(); };
  const mark = (s, r, colour, width = 1.5) => { g.strokeStyle = colour; g.lineWidth = width; g.strokeRect(sx(P.x[s]) - r, sy(P.y[s]) - r, 2 * r, 2 * r); };
  const corners = (s, r) => { const x = sx(P.x[s]), y = sy(P.y[s]), l = r * 0.45; g.strokeStyle = orange; g.lineWidth = 2; g.beginPath(); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + i * (r - l), y + j * r); g.lineTo(x + i * r, y + j * r); g.lineTo(x + i * r, y + j * (r - l)); } g.stroke(); };
  if (picked.length) { g.fillStyle = orange; const r = Math.max(1.5, point() / 2); for (const s of picked) g.fillRect(sx(P.x[s]) - r, sy(P.y[s]) - r, 2 * r, 2 * r); }
  const line = (list, colour, width, dash) => { if (list.length < 2) return; g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath(); list.forEach((s, i) => g[i ? 'lineTo' : 'moveTo'](sx(P.x[s]), sy(P.y[s]))); g.stroke(); g.setLineDash([]); };
  line(walked, ink, 1.2, [5, 4]);
  const playing = at.get(S.q.ids[S.q.i]);
  if (set().path && playing !== undefined) { const path = S.q.ids.slice(S.q.i, S.q.i + 12).map((id) => at.get(id)).filter((s) => s !== undefined); g.strokeStyle = orange; g.lineWidth = 1.2; path.slice(1, 12).forEach((s, i) => { const a = path[i], ax = sx(P.x[a]), ay = sy(P.y[a]), bx = sx(P.x[s]), by = sy(P.y[s]); g.globalAlpha = 0.6 * (1 - i / 12); g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2 + (ay - by) * 0.25, (ay + by) / 2 + (bx - ax) * 0.25, bx, by); g.stroke(); }); g.globalAlpha = 1; path.slice(1, 12).forEach((s, i) => { g.font = `400 9px ${mono}`; g.fillStyle = orange; g.textAlign = 'left'; g.fillText(i + 1, sx(P.x[s]) + 4, sy(P.y[s]) - 4); }); }
  // one song: its lines to the hubs and its cover
  const one = focus >= 0 ? focus : hover;
  if (one >= 0 && songs[one]) {
    const x = sx(P.x[one]), y = sy(P.y[one]), base = []; let b = 0; for (const k of kinds) { if (k.of[one] >= 0) base.push(b + k.of[one]); b += k.names.length; }
    for (const i of base) {
      const hx = sx(P.hx[i]), hy = sy(P.hy[i]), d = Math.hypot(hx - x, hy - y) || 1; g.strokeStyle = css(col.hub(i), 0.9); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(hx, hy); g.stroke();
      if (focus >= 0 && view.k * lay.gap > 14) { const far = Math.min(d, 120 + base.indexOf(i) * 16); tag(`${H[i].k.id}: ${String(H[i].name).toLowerCase().slice(0, 24)}`, x + ((hx - x) / d) * far, y + ((hy - y) / d) * far, 10); }
    }
    const s = songs[one], size = Math.max(0, Math.min(180, view.k * lay.gap * 2.2));
    if (size > 40 && s.path) { let img = art.get(s.id); if (!img) { if (art.size > 60) art.clear(); img = artImg(s); img.onload = kick; art.set(s.id, img); } if (img.complete && img.naturalWidth) g.drawImage(img, x - size / 2, y - size - 10, size, size); }
    mark(one, point() / 2 + 3, ink);
    if (focus >= 0) { tag(`${s.t}  ${s.a || '-'}`, x, y + point() / 2 + 14, 12, pick, onPick); tag([s.label, s.bpm ? Math.round(s.bpm) + ' bpm' : '', s.y || '', clock(s.ms / 1000)].filter(Boolean).join('  ').toLowerCase(), x, y + point() / 2 + 34, 10); }
  }
  if (playing !== last) { if (last >= 0 && playing !== undefined && motion() && last < songs.length) trip = { a: last, b: playing, t0: performance.now() }; last = playing ?? -1; }
  const way = trip ? (performance.now() - trip.t0) / 1400 : 1; if (way >= 1 || (trip && trip.b !== playing)) trip = null;
  if (trip) {
    const ax = sx(P.x[trip.a]), ay = sy(P.y[trip.a]), bx = sx(P.x[playing]), by = sy(P.y[playing]), mx = (ax + bx) / 2 + (ay - by) * 0.25, my = (ay + by) / 2 + (bx - ax) * 0.25;
    const on = (t) => { t = Math.max(0, t); const e = t * t * (3 - 2 * t), u = 1 - e; return [u * u * ax + 2 * u * e * mx + e * e * bx, u * u * ay + 2 * u * e * my + e * e * by]; };
    g.strokeStyle = orange; for (let i = 0; i < 24; i++) { const p = on(way - i * 0.012), q = on(way - (i + 1) * 0.012); g.globalAlpha = 1 - i / 24; g.lineWidth = 5 * (1 - i / 24); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
    const [x, y] = on(way); g.globalAlpha = 1; boat(x, y, bx >= ax ? 1 : -1);
  } else if (playing !== undefined) { corners(playing, point() / 2 + 7 + level * 9); boat(sx(P.x[playing]), sy(P.y[playing]) - point() / 2 - 12 - level * 9, 1); }
  if (hover >= 0 && hover !== focus && songs[hover]) tag(`${songs[hover].t}  ${songs[hover].a || '-'}`, sx(P.x[hover]), sy(P.y[hover]) - point() / 2 - 14, 12, pick, onPick);
  if (lasso) { g.strokeStyle = orange; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); lasso.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](a, b)); g.closePath(); g.stroke(); g.setLineDash([]); }
}

function frame() {
  raf = 0; if (S.page !== 'map' || !V) return;
  const w = V.stage.clientWidth, h = V.stage.clientHeight, dpr = devicePixelRatio || 1; if (!w || !h) return;
  for (const c of [V.gl, V.top]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); dirty = true; }
  if (fly) { const t = fly.ms ? Math.min(1, (performance.now() - fly.t0) / fly.ms) : 1, e = 1 - (1 - t) ** 3, k = fly.k0 * (fly.k1 / fly.k0) ** e, cx = fly.x0 + (fly.x1 - fly.x0) * e, cy = fly.y0 + (fly.y1 - fly.y0) * e; view = { k, x: w / 2 - cx * k, y: h / 2 - cy * k }; dirty = true; if (t === 1) fly = null; }
  const morphing = dur && performance.now() - t0 < dur + 40; if (morphing) dirty = true;
  if (gl && dirty) { paintGl(w, h, dpr); dirty = false; }
  const g = V.g; g.setTransform(dpr, 0, 0, dpr, 0, 0); paintTop(g, w, h);
  if (fly || morphing || trip) raf = requestAnimationFrame(frame);
}
const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
const redo = () => { dirty = true; kick(); };

// ---- moving about ----------------------------------------------------------------------------------------------------
const size = () => [V.stage.clientWidth || 800, V.stage.clientHeight || 600];
function goTo(cx, cy, k) { const [w, h] = size(); fly = { t0: performance.now(), ms: motion() ? 650 : 0, k0: view.k, k1: k, x0: (w / 2 - view.x) / view.k, y0: (h / 2 - view.y) / view.k, x1: cx, y1: cy }; redo(); }
// the middle and the width of nearly all songs, so that a few far ones do not make the rest small
const box = () => { if (!lay?.x.length) return [0, 0, 2100, 2100]; if (!lay.box) { const e = (a) => { const v = Float32Array.from(a).sort(); return [v[Math.floor(v.length * 0.004)], v[Math.ceil(v.length * 0.996) - 1]]; }, [a, b] = e(lay.x), [c, d] = e(lay.y); lay.box = [(a + b) / 2, (c + d) / 2, b - a + 60, d - c + 60]; } return lay.box; };
const fit = () => { const [w, h] = size(), b = box(); return Math.min(w / b[2], h / b[3]) * 0.86; };
const whole = () => { focus = -1; goTo(box()[0], box()[1], fit()); };
function flyTo(s) { if (!lay) return; focus = s; goTo(lay.x[s], lay.y[s], Math.max(view.k, Math.min(90 / lay.gap, 60))); }
function zoom(f, x, y) { const k = Math.max(fit() * 0.6, Math.min(Math.max(2, 130 / (lay?.gap || 10)), view.k * f)); f = k / view.k; view = { k, x: x - (x - view.x) * f, y: y - (y - view.y) * f }; fly = null; redo(); }
function nearest(px, py) {
  if (!lay) return -1;
  const x = (px - view.x) / view.k, y = (py - view.y) / view.k, r = Math.max(7, point()) / view.k; let best = -1, d = r * r;
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) for (const s of grid.get(((cx + 2048) << 12) | (cy + 2048)) || []) { const v = (lay.x[s] - x) ** 2 + (lay.y[s] - y) ** 2; if (v < d) { d = v; best = s; } }
  return best;
}
const hubAt = (x, y) => labels.find(({ r }) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3])?.h ?? -1;
const members = (h) => { let base = 0; for (const k of kinds) { if (h < base + k.names.length) return songs.filter((_, s) => k.of[s] === h - base).map((s) => s.id); base += k.names.length; } return []; };
function playSong(s) { const h = lay.dom[s]; playList(h >= 0 ? members(h) : [songs[s].id], h >= 0 ? String(H[h].name).toLowerCase() : 'map', songs[s].id); }
function playFromHere(s) { walked = walk(kinds, lay.x, lay.y, songs.map((x) => x.a), s, 60); playList(walked.map((i) => songs[i].id), 'from ' + songs[s].t.toLowerCase().slice(0, 24)); toast(`${walked.length} songs along the connections`); redo(); }
hooks.songMenu.push((list) => (S.page === 'map' && list.length === 1 && at.has(list[0].id) ? [['play from here', 'along the lines', () => playFromHere(at.get(list[0].id))], ['show on the map', '', () => flyTo(at.get(list[0].id))]] : []));
const boardOf = (ids, name) => ({ rows: ids, name: () => name });

function taken(e) {
  const r = V.stage.getBoundingClientRect(), poly = lasso; lasso = null;
  picked = songs.flatMap((_, s) => { const x = sx(lay.x[s]), y = sy(lay.y[s]); let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > y !== poly[j][1] > y && x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) inside = !inside; return inside ? [s] : []; });
  redo(); if (!picked.length) return toast('no songs inside');
  const ids = picked.map((s) => songs[s].id); pickMenu({ clientX: e.clientX || r.left + r.width / 2, clientY: e.clientY || r.top + 40 }, ids);
}
const pickMenu = (e, ids) => menu(e, [spaced(ids.length) + ' songs', ['play', '', () => playList(ids, 'from the map')], ['keep as a playlist', '+', () => addPlaylist({ kind: 'fixed', name: 'from the map', ids }, true)], ids.length <= 500 && ['more', '', () => songMenu(e, ids, boardOf(ids, 'from the map'))], ['let go', '', () => { picked = []; redo(); }]]);

function events(c) {
  let down = null;
  const xy = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener('pointerdown', (e) => { if (e.button) return; c.setPointerCapture(e.pointerId); c.focus(); const p = xy(e); down = { p, v: { ...view }, moved: false }; if (lassoOn || e.shiftKey) lasso = [p]; });
  c.addEventListener('pointermove', (e) => {
    const [x, y] = xy(e);
    if (!down) { const s = hubAt(x, y) >= 0 ? -1 : nearest(x, y); if (s !== hover) { hover = s; kick(); } c.style.cursor = s >= 0 || hubAt(x, y) >= 0 ? 'pointer' : lassoOn ? 'crosshair' : 'grab'; return; }
    if (Math.hypot(x - down.p[0], y - down.p[1]) > 4) down.moved = true;
    if (lasso) { lasso.push([x, y]); kick(); } else if (down.moved) { view = { k: down.v.k, x: down.v.x + x - down.p[0], y: down.v.y + y - down.p[1] }; fly = null; redo(); }
  });
  c.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = down.moved; down = null;
    if (lasso) { if (moved) return taken(e); lasso = null; }
    if (moved) return; const [x, y] = xy(e), h = hubAt(x, y);
    if (h >= 0) return goTo(lay.hx[h], lay.hy[h], Math.max(view.k * 1.3, Math.min(...size()) / (lay.hr[h] * 3 + 60)));
    const s = nearest(x, y); if (s >= 0) { focus = s; playSong(s); } else focus = -1; kick();
  });
  c.addEventListener('pointerleave', () => { hover = -1; kick(); });
  c.addEventListener('dblclick', (e) => { const [x, y] = xy(e); if (nearest(x, y) < 0) zoom(2.2, x, y); });
  c.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.02 : 0.0022)), ...xy(e)); }, { passive: false });
  c.addEventListener('contextmenu', (e) => {
    e.preventDefault(); const [x, y] = xy(e), h = hubAt(x, y), at2 = { clientX: e.clientX, clientY: e.clientY };
    if (h >= 0) { const ids = members(h), name = String(H[h].name).toLowerCase(); return menu(at2, [name, ['play', spaced(ids.length), () => playList(ids, name)], ['keep as a playlist', '+', () => addPlaylist({ kind: 'fixed', name, ids }, true)]]); }
    const s = nearest(x, y); if (s >= 0) { if (picked.includes(s)) return pickMenu(at2, picked.map((i) => songs[i].id)); focus = s; kick(); const k = lay.dom[s], ids = k >= 0 ? members(k) : [songs[s].id]; songMenu(at2, [songs[s].id], boardOf(ids, 'map')); }
  });
  c.addEventListener('keydown', (e) => {
    const [w, h] = size(), move = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if (move && !e.metaKey) { view.x += move[0]; view.y += move[1]; redo(); } else if (e.key === '+' || e.key === '=') zoom(1.4, w / 2, h / 2); else if (e.key === '-') zoom(1 / 1.4, w / 2, h / 2); else if (e.key === '0') whole(); else if (e.key === 'Enter' && focus >= 0) playSong(focus); else return;
    e.preventDefault();
  });
}

// ---- the two sides ----------------------------------------------------------------------------------------------------
function search(q) {
  const words = q.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/\s+/).filter(Boolean);
  const found = words.length ? songs.flatMap((s, i) => (words.every((w) => s.hay.includes(w)) ? [i] : [])) : [];
  V.hits = found; clear(V.results).append(...found.slice(0, 8).map((i) => { const r = row(songs[i].t, '', () => flyTo(i)); r.append(el('div.what', { text: songs[i].a || '-' })); r.classList.add('tall'); r.oncontextmenu = (e) => { e.preventDefault(); songMenu(e, [songs[i].id], boardOf([songs[i].id], 'map')); }; return r; }),
    ...(words.length ? [el('div.hint', { text: found.length ? `${spaced(found.length)} found` : 'nothing found' })] : []));
  picked = found.length < 3000 ? found : []; redo();
}
function sides() {
  const s = set(), have = CONNECTORS.filter((c) => (c.id !== 'key' || S.songs.some((x) => x.key)) && (c.id !== 'country' || S.songs.some((x) => x.land)));
  const pull = (c) => el('div.pull', {}, el('span.l', { text: c.id }), el('span.cells', { role: 'slider', 'aria-label': c.id + ' strength', 'aria-valuemin': 0, 'aria-valuemax': 4, 'aria-valuenow': s.w[c.id] || 0 }, ...[1, 2, 3, 4].map((n) => el('button' + ((s.w[c.id] || 0) >= n ? '.on' : ''), { title: `${c.id}: ${n} of 4`, 'aria-label': `${c.id} ${n}`, onclick: () => { s.w[c.id] = s.w[c.id] === n ? 0 : n; save(); sides(); arrange(); } }))));
  const half = Math.ceil(have.length / 2);
  clear(V.left).append(el('div.cap', { text: 'pulls together' }), ...have.slice(0, half).map(pull));
  clear(V.right).append(el('div.cap', { text: 'and also' }), ...have.slice(half).map(pull));
  clear(V.does).append(
    row('colours by', s.colour, (e) => menu(e, ['colours by', ...kinds.map((k) => [k.id, '', () => { s.colour = k.id; save(); sides(); upload(); redo(); }])])),
    row('lasso', lassoOn ? 'on' : 'shift drag', () => { lassoOn = !lassoOn; sides(); }, { cls: lassoOn ? 'on' : '' }),
    row('queue line', s.path ? 'on' : 'off', () => { s.path = !s.path; save(); sides(); redo(); }));
  clear(V.does2).append(
    row('whole map', '0', whole),
    row('playing song', '', () => { const i = at.get(S.q.ids[S.q.i]); if (i === undefined) return toast('nothing is playing'); flyTo(i); }),
    row('play from here', '', () => { const i = focus >= 0 ? focus : at.get(S.q.ids[S.q.i]); if (i === undefined) return toast('choose a song on the map first'); playFromHere(i); }));
}

export function draw(node, fresh) {
  style('web');
  if (!V) {
    V = { left: el('div'), right: el('div'), does: el('div'), does2: el('div'), results: el('div'), busy: el('div.hint'), gl: el('canvas'), top: el('canvas', { tabindex: '0', 'aria-label': 'music map: arrows move, plus and minus zoom' }) };
    V.search = el('input.search', { type: 'text', placeholder: 'fly to a song', spellcheck: 'false', 'aria-label': 'search the map', oninput: () => { clearTimeout(V.wait); V.wait = setTimeout(() => search(V.search.value), 150); }, onkeydown: (e) => { if (e.key === 'Enter' && V.hits?.length) flyTo(V.hits[0]); } });
    V.stage = el('div.mapstage', {}, V.gl, V.top); V.g = V.top.getContext('2d');
    node.append(el('aside.side', {}, V.search, V.results, V.left, V.does), V.stage, el('aside.side.flip', {}, el('div.hint.pad', { text: 'click plays, right click for the menu. click a name to go there.' }), V.busy, V.right, V.does2));
    initGl(V.gl); if (!gl) V.busy.textContent = 'this mac gives no webgl: points cannot be drawn.';
    events(V.top); new ResizeObserver(redo).observe(V.stage); view = { k: fit(), x: size()[0] / 2, y: size()[1] / 2 };
  }
  if (!S.songs.length) return;
  arrange(); sides(); if (lay) { upload(); if (S.arg && at.has(S.arg)) { flyTo(at.get(S.arg)); S.arg = undefined; } }
  if (fresh && motion()) V.stage.animate([{ opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1 }], { duration: 400, easing: 'ease-out' });
  redo();
}
export function sound() { if (!lay) return; const b = listen().bands; let n = 0; for (let i = 0; i < 20; i++) n += b[i]; level = Math.max(0, n / 20 / 255 - 0.25) * 1.3; kick(); }
/** the map goes with the song that plays */
export const onSong = () => { level = 0; const s = song(); if (lay && s && at.has(s.id)) flyTo(at.get(s.id)); kick(); };
/** for tests: the time of one whole frame with the graphics card waited for */
export function bench(rounds = 20) {
  const [w, h] = size(), dpr = devicePixelRatio || 1, pixel = new Uint8Array(4); let gpu = 0, top = 0;
  for (let i = 0; i < rounds; i++) { let a = performance.now(); paintGl(w, h, dpr); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); gpu += performance.now() - a; a = performance.now(); V.g.setTransform(dpr, 0, 0, dpr, 0, 0); paintTop(V.g, w, h); top += performance.now() - a; }
  return { songs: lay.x.length, hubs: H.length, size: [V.gl.width, V.gl.height], glMs: +(gpu / rounds).toFixed(2), topMs: +(top / rounds).toFixed(2), busy: V.busy.textContent };
}
export const probe = { ready: () => !!lay, trip: () => !!trip, flyTo, whole, zoom, playFromHere, get walked() { return walked; }, screen: (s) => { const r = V.top.getBoundingClientRect(); return [r.left + sx(lay.x[s]), r.top + sy(lay.y[s])]; }, nearest };

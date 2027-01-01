// Plays an endless mp3 or aac stream through Web Audio. WebKit lets nobody listen into an <audio> that never ends, so the
// stream is cut into frames here, decoded, and played by a small processor: then the pictures and the recorder hear it too.
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const KBPS = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]];
/** the mp3 or adts frame that starts at i, or null */
export function head(b, i) {
  if (b[i] !== 0xff || i + 7 > b.length) return null; const x = b[i + 1];
  if ((x & 0xf6) === 0xf0) {
    const rate = RATES[(b[i + 2] >> 2) & 15], size = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    return rate && size > 7 ? { kind: 'aac', rate, size, n: 1024 } : null;
  }
  if ((x & 0xe6) !== 0xe2) return null;
  const v = (x >> 3) & 3, r = (b[i + 2] >> 2) & 3, k = KBPS[v === 3 ? 0 : 1][b[i + 2] >> 4]; if (v === 1 || r === 3 || !k) return null;
  const rate = [44100, 48000, 32000][r] / [4, 0, 2, 1][v], n = v === 3 ? 1152 : 576;
  return { kind: 'mp3', rate, n, size: Math.floor(n / 8 * k * 1000 / rate) + ((b[i + 2] >> 1) & 1) };
}
/** cuts bytes into frames; a frame counts when another of its kind follows. `rest` belongs in front of the next bytes */
export function frames(b) {
  const list = []; let i = 0;
  while (i + 7 <= b.length) {
    const h = head(b, i); if (!h) { i++; continue; }
    if (i + h.size + 7 > b.length) break;
    if (head(b, i + h.size)?.kind !== h.kind && !(b[i + h.size] === 0x49 && b[i + h.size + 1] === 0x44)) { i++; continue; }   // 'ID': a tag between two pieces
    list.push({ ...h, data: b.subarray(i, i + h.size) }); i += h.size;
  }
  return { list, rest: b.slice(i) };
}
/** takes the titles out of a shoutcast stream: after `every` bytes of sound one length byte (×16), then StreamTitle='…'; */
export function icy(every, say) {
  let left = every, need = 0, meta = [];
  return (b) => {
    if (!(every > 0)) return [b]; const out = [];
    for (let i = 0; i < b.length;) {
      if (left > 0) { const n = Math.min(left, b.length - i); out.push(b.subarray(i, i + n)); i += n; left -= n; if (!left) need = -1; continue; }
      if (need < 0) { need = b[i++] * 16; meta = []; } else { const n = Math.min(need, b.length - i); meta.push(...b.subarray(i, i + n)); i += n; need -= n; if (!need) { const t = new TextDecoder().decode(new Uint8Array(meta)).match(/StreamTitle='(.*?)';/)?.[1]; if (t !== undefined) say(t); } }
      if (!need) left = every;
    }
    return out;
  };
}

// a ring of about 20 seconds; a windowed sinc brings the station's rate to the computer's
const PLAY = `
registerProcessor('stream', class extends AudioWorkletProcessor {
  constructor() { super(); this.N = 1 << 20; this.b = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 8; this.r = 8; this.f = 0; this.on = false; this.tick = 0;
    this.port.onmessage = ({ data: d }) => { if (d.end) { this.end = true; return; } if (d.rate !== this.rate) this.table(d.rate);
      const l = d.l, r = d.r || d.l; for (let i = 0; i < l.length; i++) { const k = (this.w + i) & (this.N - 1); this.b[0][k] = l[i]; this.b[1][k] = r[i]; } this.w += l.length; }; }
  table(rate) { this.rate = rate; const s = this.step = rate / sampleRate, c = s === 1 ? 1 : 0.95 * Math.min(1, 1 / s); this.t = new Float32Array(257 * 16);
    for (let p = 0; p <= 256; p++) { let sum = 0; for (let k = 0; k < 16; k++) { const x = k - 7 - p / 256, a = Math.PI * x * c, v = (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (Math.abs(x) < 8 ? 0.42 + 0.5 * Math.cos(Math.PI * x / 8) + 0.08 * Math.cos(Math.PI * x / 4) : 0); this.t[p * 16 + k] = v; sum += v; } for (let k = 0; k < 16; k++) this.t[p * 16 + k] /= sum; } }
  process(_, [[L, R]]) {
    if (this.end) return false; const m = this.N - 1, [a, b] = this.b, ahead = this.rate ? (this.w - this.r) / this.rate : 0;
    if (!this.on && ahead > 1) this.on = true;
    for (let i = 0; this.on && i < L.length; i++) {
      if (this.r + 9 > this.w) { this.on = false; break; }
      const p = Math.round(this.f * 256) * 16; let x = 0, y = 0; for (let k = 0; k < 16; k++) { const j = (this.r + k - 7) & m, g = this.t[p + k]; x += a[j] * g; y += b[j] * g; }
      L[i] = x; if (R) R[i] = y; this.f += this.step; const n = this.f | 0; this.r += n; this.f -= n;
    }
    if (!(this.tick++ % 64)) this.port.postMessage({ ahead, on: this.on });
    return true;
  }
});`;
const loaded = new WeakMap(), wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** starts a stream; tells on.play(), on.wait(), on.title(text), on.fail(words). Gives { node, stop(), seconds } */
export async function tune(ctx, url, on) {
  if (!loaded.has(ctx)) loaded.set(ctx, ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([PLAY], { type: 'text/javascript' }))));
  await loaded.get(ctx);
  const node = new AudioWorkletNode(ctx, 'stream', { numberOfInputs: 0, outputChannelCount: [2] }), cut = new AbortController();
  let done = false, ahead = 0, playing = null, sent = 0, dec = null, kind = '', stamp = 0;
  const me = { node, seconds: 0, rate: 0, stop() { if (done) return; done = true; cut.abort(); if (dec && dec.state !== 'closed') dec.close(); node.port.postMessage({ end: true }); } };
  const fail = (t) => { if (!done) { me.stop(); on.fail?.(t); } };
  node.port.onmessage = ({ data }) => { if (done) return; ahead = data.ahead; sent = 0; if (data.on !== playing) { playing = data.on; if (playing) on.play?.(); else if (me.seconds) on.wait?.(); } };
  const decoder = (h) => {
    if (dec && dec.state !== 'closed') dec.close(); kind = h.kind + h.rate;
    dec = new AudioDecoder({ error: () => fail('this station cannot be decoded'), output: (a) => {
      if (done) return a.close(); const ch = [0, 1].slice(0, a.numberOfChannels).map((planeIndex) => { const f = new Float32Array(a.numberOfFrames); a.copyTo(f, { planeIndex, format: 'f32-planar' }); return f; });
      me.rate = a.sampleRate; const s = a.numberOfFrames / a.sampleRate; me.seconds += s; sent += s; a.close(); node.port.postMessage({ l: ch[0], r: ch[1], rate: me.rate }, ch.map((f) => f.buffer)); } });
    dec.configure({ codec: h.kind === 'mp3' ? 'mp3' : h.rate <= 24000 ? 'mp4a.40.5' : 'mp4a.40.2', sampleRate: h.rate, numberOfChannels: 2 });
  };
  (async () => {
    for (let tries = 0; !done && tries < (me.seconds ? 60 : 5); tries++) {   // once it was heard, a station gets a quarter of an hour to come back
      if (tries) { on.wait?.(); await wait(Math.min(15000, 1000 * tries)); if (done) return; }
      // a station can fall silent without hanging up: 15 s without a byte and it is called again
      let last = Date.now(); const my = new AbortController(), dog = setInterval(() => { if (done || Date.now() - last > 15000) my.abort(); }, 1000);
      try {
        const r = await fetch(url, { headers: { 'Icy-MetaData': '1' }, signal: AbortSignal.any([cut.signal, my.signal]) }); if (!r.ok) { if (!me.seconds) return fail('this station does not answer'); continue; }
        const read = r.body.getReader(), split = icy(+r.headers.get('icy-metaint') || 0, (t) => on.title?.(t)); let rest = new Uint8Array(0);
        while (!done) {
          const { value, done: over } = await read.read(); if (over) break; last = Date.now();
          const parts = split(value), b = new Uint8Array(rest.length + parts.reduce((n, p) => n + p.length, 0)); b.set(rest); let at = rest.length; for (const p of parts) { b.set(p, at); at += p.length; }
          const got = frames(b); rest = got.rest;
          if (!got.list.length && rest.length > 1 << 18) return fail('a kind of sound that is not read here'); if (rest.length > 1 << 18) rest = rest.slice(-4096);
          for (const f of got.list) { if (done) return; if (kind !== f.kind + f.rate) decoder(f); dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: stamp, data: f.data })); stamp += Math.round(f.n / f.rate * 1e6); while (!done && (ahead + sent > 12 || dec.decodeQueueSize > 200)) { await wait(100); last = Date.now(); } }
          if (got.list.length) tries = 0;
        }
      } catch (e) { if (done) return; if (dec?.state === 'closed') return fail('this station cannot be decoded'); }
      finally { clearInterval(dog); my.abort(); }
    }
    fail('the station went away');
  })();
  return me;
}

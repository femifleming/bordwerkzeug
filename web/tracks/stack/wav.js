// Reading a WAV file's bytes: just enough for what gforth's wav.fs and PostScript's bytebeat.ps write
// (PCM, 8 or 16 bit, mono or stereo). No DOM: node tests use it. Used by both stack and paper.

export function b64bytes(b64) {
  if (!b64) return new Uint8Array(0);
  if (typeof atob === 'function') return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** -> { ok, rate, bits, channels, frames, samples: Float32Array (mono, -1..1), error } */
export function parseWav(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : b64bytes(bytes);
  const str = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  const u16 = o => b[o] | (b[o + 1] << 8), u32 = o => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  if (b.length < 12 || str(0, 4) !== 'RIFF' || str(8, 4) !== 'WAVE') return { ok: false, error: 'these bytes don\'t start with RIFF ... WAVE, so it isn\'t a WAV file' };
  let o = 12, fmt = null, data = null;
  while (o + 8 <= b.length) {
    const id = str(o, 4), len = u32(o + 4);
    if (id === 'fmt ') fmt = { format: u16(o + 8), channels: u16(o + 10), rate: u32(o + 12), bits: u16(o + 22) };
    if (id === 'data') { data = [o + 8, Math.min(len, b.length - o - 8)]; break; }
    o += 8 + len + (len & 1);
  }
  if (!fmt) return { ok: false, error: 'no fmt chunk: the header is missing its description of the sound' };
  if (!data) return { ok: false, error: 'no data chunk: the header is there, but no sound after it' };
  if (fmt.format !== 1 || (fmt.bits !== 8 && fmt.bits !== 16)) return { ok: false, error: `a WAV I can't read (format ${fmt.format}, ${fmt.bits} bits)` };
  const bps = fmt.bits / 8, frames = Math.floor(data[1] / (bps * fmt.channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < fmt.channels; c++) {
      const p = data[0] + (i * fmt.channels + c) * bps;
      s += bps === 1 ? (b[p] - 128) / 128 : (((b[p] | (b[p + 1] << 8)) << 16) >> 16) / 32768;
    }
    samples[i] = s / fmt.channels;
  }
  return { ok: true, rate: fmt.rate, bits: fmt.bits, channels: fmt.channels, frames, samples, dataStart: data[0], bytes: b };
}

/** draws a whole sound small: one min-max line per pixel column */
export function drawOverview(canvas, samples, { color = '#8fc7a0', at = -1 } = {}) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  if (!samples || !samples.length) return;
  g.strokeStyle = color; g.lineWidth = 1; g.beginPath();
  const per = samples.length / w;
  for (let x = 0; x < w; x++) {
    let lo = 1, hi = -1;
    for (let i = Math.floor(x * per), e = Math.min(samples.length, Math.floor((x + 1) * per) + 1); i < e; i++) { const v = samples[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo > hi) continue;
    g.moveTo(x + 0.5, h / 2 - hi * (h / 2 - 2)); g.lineTo(x + 0.5, h / 2 - lo * (h / 2 - 2) + 1);
  }
  g.stroke();
  if (at >= 0) { g.fillStyle = '#f2c46a'; g.fillRect(Math.round(at * w), 0, 2, h); }
}

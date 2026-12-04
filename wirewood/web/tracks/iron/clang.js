// Pure helpers for the C and C++ benches (iron and plug). No DOM: node tests import this file.
//
//   parseClang(text)          clang's messages -> [{ file, line, col, kind, msg, kind }]
//   friendlyC(msg)            one of those messages, said kindly, for someone new to C
//   parseWav(base64|bytes)    a 16-bit PCM WAV -> { sampleRate, channels, samples: Float32Array }
//   measure(samples, sr)      peak, rms, a pitch guess, and the biggest jump between two samples
//   goertzel(samples, sr, f)  how strong one frequency is (0..1 for a sine of that amplitude)
//   lines(stdout)             what a program printed, as trimmed lines
//   numbers(stdout)           every number it printed, in order

export function parseClang(text, files = ['main.c', 'main.cpp', 'members', 'process', 'rig']) {
  const out = [];
  const names = files.map(f => f.replace(/\./g, '\\.')).join('|');
  const re = new RegExp(`(?:^|[\\s/])(${names}):(\\d+):(\\d+): (error|warning|fatal error): (.*)$`, 'gm');
  let m;
  while ((m = re.exec(String(text || '')))) out.push({ file: m[1], line: +m[2], col: +m[3], kind: m[4], msg: m[5] });
  return out;
}

export function friendlyC(msg) {
  const m = String(msg || '');
  let x;
  if ((x = m.match(/use of undeclared identifier '(\w+)'/))) return `I don't know "${x[1]}". Is it spelled the same everywhere (capitals count), and made (declared) above this line?`;
  if ((x = m.match(/(?:call to undeclared function|implicit declaration of function) '(\w+)'/))) return `C doesn't know a function called "${x[1]}". Check the spelling, or the #include that brings it in.`;
  if (/expected ';'/.test(m)) return `A semicolon is missing: in C every instruction ends with ; (look at the end of this line or the one above).`;
  if (/expected '\}'/.test(m)) return `A { never got its closing }. Count them: every { needs a partner.`;
  if (/expected '\)'/.test(m)) return `A ( never got its closing ).`;
  if (/expected expression/.test(m)) return `C expected a value here (a number, a name, a calculation) and found something else.`;
  if ((x = m.match(/format specifies type '([^']+)' but the argument has type '([^']+)'/))) return `printf mismatch: the %-code wants ${x[1]}, you gave it ${x[2]}. Use %d for whole numbers (int), %f for floats.`;
  if ((x = m.match(/redefinition of '(\w+)'/))) return `"${x[1]}" is made twice. Give the second one another name, or drop its type to change the first.`;
  if (/non-void function does not return a value/.test(m)) return `This function promised to give back a value (its type isn't void) but never says return.`;
  if ((x = m.match(/too (few|many) arguments to function call, expected (\d+)/))) return `This function takes ${x[2]} value${x[2] === '1' ? '' : 's'} in its brackets; you gave ${x[1] === 'few' ? 'fewer' : 'more'}.`;
  if (/no member named '(\w+)'/.test(m)) return m.replace(/no member named '(\w+)' in '([^']+)'/, 'the struct $2 has no field called "$1": check the spelling against the struct');
  if (/member reference type .* is a pointer; did you mean to use '->'/.test(m)) return `This is a pointer to a struct: reach inside it with -> instead of a dot.`;
  if (/member reference type .* is not a pointer; did you mean to use '\.'/.test(m)) return `This is a struct itself, not a pointer: use a dot instead of ->.`;
  if (/array index \d+ is past the end/.test(m)) return `That index is past the end of the array. An array of 8 has indexes 0 to 7.`;
  if (/unknown type name '(\w+)'/.test(m)) return m.replace(/unknown type name '(\w+)'/, 'C doesn\'t know the type "$1": a spelling slip, or a missing #include?');
  if (/missing terminating/.test(m)) return `A string's closing quote " is missing.`;
  if (/file not found/.test(m)) return m + ' (check the name in the #include)';
  return m;
}

/** what went wrong in a c.run result, as { line, error, lines } for the editor */
export function compileProblem(errors, map = null) {
  const all = parseClang(errors);
  const errs = all.filter(e => e.kind !== 'warning');
  const first = errs[0] || all[0];
  const at = e => (map ? map(e.file, e.line) : e.line);
  if (!first) return { error: 'It didn\'t compile: ' + String(errors || '').split('\n').filter(Boolean).slice(0, 3).join(' / ') };
  return {
    line: at(first),
    error: (at(first) ? `line ${at(first)}: ` : '') + friendlyC(first.msg),
    lines: errs.slice(0, 6).map(e => [at(e), friendlyC(e.msg)]).filter(([l]) => l),
  };
}

/** clang's text with the long temp-folder paths cut off, for the console */
export function tidyClang(text) {
  return String(text || '').replace(/\/(?:private\/)?(?:var|tmp)\/[^\s:]*\/(main\.cpp?|prog)/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
}

// ------------------------------------------------------------------ WAV

function bytesOf(src) {
  if (src instanceof Uint8Array) return src;
  const bin = atob(String(src));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

export function parseWav(src) {
  if (!src) return null;
  const b = bytesOf(src);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = o => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let o = 12, sampleRate = 48000, channels = 1, bits = 16, data = null;
  while (o + 8 <= b.length) {
    const id = tag(o), size = dv.getUint32(o + 4, true);
    if (id === 'fmt ') { channels = dv.getUint16(o + 10, true); sampleRate = dv.getUint32(o + 12, true); bits = dv.getUint16(o + 22, true); }
    if (id === 'data') { data = [o + 8, Math.min(size, b.length - o - 8)]; break; }
    o += 8 + size + (size & 1);
  }
  if (!data || bits !== 16) return null;
  const frames = Math.floor(data[1] / 2 / channels);
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i++) samples[i] = dv.getInt16(data[0] + i * 2 * channels, true) / 32768;
  return { sampleRate, channels, samples };
}

// ------------------------------------------------------------------ listening without ears (for checks)

export function measure(samples, sr = 48000, from = 0, to = samples ? samples.length : 0) {
  if (!samples || !samples.length) return { peak: 0, rms: 0, hz: 0, jump: 0, seconds: 0 };
  from = Math.max(0, Math.floor(from)); to = Math.min(samples.length, Math.floor(to));
  let peak = 0, sum = 0, ups = 0, jump = 0, firstUp = -1, lastUp = -1;
  let mean = 0;
  for (let i = from; i < to; i++) mean += samples[i];
  mean /= Math.max(1, to - from);
  for (let i = from; i < to; i++) {
    const x = samples[i];
    peak = Math.max(peak, Math.abs(x)); sum += x * x;
    if (i > from) {
      jump = Math.max(jump, Math.abs(x - samples[i - 1]));
      if (samples[i - 1] - mean < 0 && x - mean >= 0) { ups++; if (firstUp < 0) firstUp = i; lastUp = i; }
    }
  }
  // pitch: rising zero crossings, timed from the first to the last (good for simple waves)
  const hz = ups > 1 ? (ups - 1) * sr / (lastUp - firstUp) : 0;
  return { peak, rms: Math.sqrt(sum / Math.max(1, to - from)), hz, jump, seconds: samples.length / sr };
}

export function goertzel(samples, sr, f, from = 0, to = samples.length) {
  from = Math.max(0, Math.floor(from)); to = Math.min(samples.length, Math.floor(to));
  const n = Math.max(1, to - from), k = 2 * Math.cos(2 * Math.PI * f / sr);
  let s1 = 0, s2 = 0;
  for (let i = from; i < to; i++) { const s0 = samples[i] + k * s1 - s2; s2 = s1; s1 = s0; }
  const power = s1 * s1 + s2 * s2 - k * s1 * s2;
  return 2 * Math.sqrt(Math.max(0, power)) / n;
}

export const lines = text => String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
export const numbers = text => (String(text || '').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) || []).map(Number);
export const near = (a, b, tol) => Math.abs(a - b) <= tol;

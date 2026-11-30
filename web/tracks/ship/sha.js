// sha256 in plain JavaScript (no DOM, no crypto library), so node tests and the app agree to the bit.
// The bench uses crypto.subtle when the page has it, and this when it doesn't (the app's own
// scheme isn't a "secure context", and browsers only hand crypto.subtle to secure pages).

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);

/** text -> bytes (UTF-8) */
export const utf8 = s => new TextEncoder().encode(String(s));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** sha256 of bytes (Uint8Array) or text, as 64 hex digits */
export function sha256(data) {
  const msg = typeof data === 'string' ? utf8(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  const len = msg.length, total = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(total);
  buf.set(msg); buf[len] = 0x80;
  const bits = len * 8, dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(total - 4, bits >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15], b = W[i - 2];
      W[i] = (W[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + W[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map(x => x.toString(16).padStart(8, '0')).join('');
}

/** the same, but through the browser's crypto.subtle when it's there (a Promise of hex) */
export async function sha256Subtle(data) {
  const msg = typeof data === 'string' ? utf8(data) : data;
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) return sha256(msg);
  const d = await s.digest('SHA-256', msg);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ pretend release files
// A release asset here is a few hundred bytes that look like the start of a zip ("PK"), a list of
// what's inside, then some deterministic noise. Same name + contents + version -> same bytes,
// so the sha256s in the lessons never change.

export function fakeZip(name, contents, version = '1.0.0') {
  const head = `PK\u0003\u0004 ${name} ${version}\n` + contents.join('\n') + '\n';
  const h = utf8(head), out = new Uint8Array(h.length + 256);
  out.set(h);
  let x = 0;
  for (const ch of name + version) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  for (let i = h.length; i < out.length; i++) { x = (x * 1664525 + 1013904223) >>> 0; out[i] = x >>> 24; }
  return out;
}

/** a release: { repo, tag, assets: [{ name, bytes, contents, sha }] } */
export function makeRelease(repo, version, assets) {
  return { repo, tag: 'v' + version, version,
    assets: assets.map(([name, contents]) => { const bytes = fakeZip(name, contents, version); return { name, contents, bytes, size: bytes.length, sha: sha256(bytes) }; }) };
}

// the releases the lessons use (made up, shaped like the owner's real ones)
const GLIMMER = ['Glimmer-macOS/', 'Glimmer-macOS/Glimmer.app/', 'Glimmer-macOS/Glimmer.component/', 'Glimmer-macOS/Glimmer.vst3/', 'Glimmer-macOS/README.md'];
export const RELEASES = {
  glimmer: makeRelease('you/glimmer', '1.0.0', [['Glimmer-macOS.zip', GLIMMER], ['Glimmer-Windows.zip', ['Glimmer-Windows/', 'Glimmer-Windows/Glimmer.exe', 'Glimmer-Windows/Glimmer.vst3/']], ['Glimmer-Linux.tar.gz', ['Glimmer-Linux/', 'Glimmer-Linux/Glimmer', 'Glimmer-Linux/Glimmer.lv2/']]]),
  glimmer11: makeRelease('you/glimmer', '1.1.0', [['Glimmer-macOS.zip', GLIMMER], ['Glimmer-Windows.zip', ['Glimmer-Windows/', 'Glimmer-Windows/Glimmer.exe']]]),
  drift: makeRelease('you/drift', '2.0.1', [['Drift-mac.zip', ['Drift/', 'Drift/Drift.saver/', 'Drift/install-mac.sh']], ['Drift-windows.zip', ['Drift/', 'Drift/Drift.scr']]]),
};

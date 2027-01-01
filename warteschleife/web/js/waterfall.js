// The waterfall in black and white. The graphics chip keeps the last thousand rows as they came, each with the place in the band it
// was heard at, so moving, zooming, floor and ceiling hold for everything in sight at once and on every frame.
const N = 1024, VS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`, FS = `#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D ROWS, AT; uniform vec2 SIZE, VIEW, RANGE; uniform float HEAD, THICK; out vec4 c;
float bin(int x, int y) { return texelFetch(ROWS, ivec2(clamp(x, 0, ${N - 1}), y), 0).r * 255. - 255.; }
float level(float khz, float row, float wide) {   // one row at one place: smooth between two points, the loudest of them when several fall on one pixel
  if (row < 0. || row < HEAD - ${N - 2}.) return -999.; int y = int(row) % ${N}; vec2 a = texelFetch(AT, ivec2(0, y), 0).rg; if (a.y <= 0.) return -999.;
  float x = (khz - a.x) / a.y * ${N}. - .5, w = wide / a.y * ${N}.; if (x < -.5 || x > ${N}. - .5) return -999.;
  if (w > 1.5) { float m = -255.; int i = int(floor(x - w * .5 + .5)), n = min(int(ceil(w)), 32); for (int k = 0; k < n; k++) m = max(m, bin(i + k, y)); return m; }
  float f = fract(x); int i = int(floor(x)); f = f * f * (3. - 2. * f); return mix(bin(i, y), bin(i + 1, y), f);
}
void main() {
  float wide = VIEW.y / SIZE.x, khz = VIEW.x + gl_FragCoord.x * wide, r = HEAD - (SIZE.y - gl_FragCoord.y) / THICK - .5, k = floor(r), a = level(khz, k, wide), b = level(khz, k + 1., wide);
  float v = a < -900. ? b : b < -900. ? a : mix(a, b, r - k); if (v < -900.) { c = vec4(0, 0, 0, 1); return; }
  float s = clamp((v - RANGE.x) / (RANGE.y - RANGE.x), 0., 1.); c = vec4(vec3(pow(s, 1.15)), 1);
}`;
export function fall(canvas) {
  const g = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true }); if (!g) return null; let p, U, head = 0, shown = 0; const kept = [];
  const put = ({ bins, start, span }, y) => { g.activeTexture(g.TEXTURE0); g.texSubImage2D(g.TEXTURE_2D, 0, 0, y, N, 1, g.RED, g.UNSIGNED_BYTE, bins); g.activeTexture(g.TEXTURE1); g.texSubImage2D(g.TEXTURE_2D, 0, 0, y, 1, 1, g.RG, g.FLOAT, new Float32Array([start, span])); };
  const init = () => {
    p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x)); g.attachShader(p, x); } g.linkProgram(p); g.useProgram(p);
    U = Object.fromEntries(['ROWS', 'AT', 'SIZE', 'VIEW', 'RANGE', 'HEAD', 'THICK'].map((n) => [n, g.getUniformLocation(p, n)])); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    for (const [i, f, w] of [[0, g.R8, N], [1, g.RG32F, 1]]) { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texStorage2D(g.TEXTURE_2D, 1, f, w, N); for (const q of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, q, g.NEAREST); } g.uniform1i(U.ROWS, 0); g.uniform1i(U.AT, 1); kept.forEach((r, y) => r && put(r, y));
  }; init(); canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', init);
  return {
    clear() { head = shown = 0; kept.length = 0; }, get rows() { return head; }, lag: () => head - shown,
    row(bins, start, span) { const r = { bins: Uint8Array.from(bins), start, span }; kept[head % N] = r; put(r, head % N); head++; },
    /** start and span in kHz, lo and hi in dB; rows come from the line in bursts, the picture runs evenly behind them */
    draw(start, span, lo, hi, dt) {
      const k = devicePixelRatio || 1, w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      shown = Math.max(shown + (head - shown) * (1 - Math.exp(-dt * 5)), head - 40); g.viewport(0, 0, w, h); g.uniform2f(U.SIZE, w, h); g.uniform2f(U.VIEW, start, span); g.uniform2f(U.RANGE, lo, hi); g.uniform1f(U.HEAD, shown); g.uniform1f(U.THICK, k); g.drawArrays(g.TRIANGLES, 0, 3);
    },
  };
}

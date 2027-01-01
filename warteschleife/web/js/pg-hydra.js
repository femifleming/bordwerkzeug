// Hydra, inside the app, because a page on another site cannot hear it: hydra-synth (AGPL, web/vendor/hydra) with an
// editor of our own, and `a` fed from everything the app plays or hears.
import { bench } from './input.js';
import { ask, S, song } from './app.js';
import { el, toast } from './fx.js';
import { listen, sounding } from './sound.js';

const SITE = 'https://hydra.ojack.xyz/', GUARD = 'hydra-running';
const ex = (name, code) => ({ name, code: code.trim() + '\n' });
export const EXAMPLES = [
  ex('amber kaleid', `
// a.fft is the sound: 0 is the lowest part. ctrl+enter runs a line, alt+enter a block
a.setBins(5)
a.setSmooth(0.7)

osc(14, 0.05, () => a.fft[2] * 2)
  .color(1, 0.62, 0.12)
  .modulate(noise(3), () => a.fft[0] * 0.35)
  .kaleid(4)
  .out()

a.show()
`),
  ex('square tunnel', `
src(o0)
  .scale(() => 1.02 + a.fft[0] * 0.08)
  .color(0.94, 0.9, 0.96)
  .layer(shape(4, 0.5)
    .diff(shape(4, 0.47))
    .luma(0.2)
    .color(1, 0.75, 0.25)
    .scale(() => 0.4 + a.fft[1] * 0.8))
  .out()
`),
  ex('blue water', `
a.setSmooth(0.85)
osc(7, 0.03, 0)
  .color(0.1, 0.3, 0.9)
  .modulate(noise(2, 0.2), () => 0.05 + a.fft[0] * 0.5)
  .modulate(osc(40, 0.1).rotate(Math.PI / 2), 0.02)
  .add(shape(64, 0.16, 0.3).color(0.8, 0.85, 1)
    .scrollY(() => 0.22 - a.fft[1] * 0.1)
    .modulate(noise(6), 0.06))
  .out()
`),
  ex('night cells', `
voronoi(() => 4 + a.fft[3] * 30, 0.3, 0.2)
  .kaleid(2)
  .mult(osc(20, 0.05, 1.2))
  .contrast(() => 1 + a.fft[1] * 2)
  .out()
`),
  ex('on the beat', `
// bpm and time come from the song: arrays step along with it
shape([3, 4, 6, 4], 0.3)
  .scale(() => 0.8 + a.fft[0])
  .repeat([2, 3, 2, 5], 2)
  .color([1, 0.2], 0.6, [0.2, 1])
  .blend(o0, 0.7)
  .out()
`),
];
const WORDS = 'osc noise voronoi shape gradient solid src rotate scale pixelate repeat repeatX repeatY kaleid scroll scrollX scrollY posterize shift invert contrast brightness luma thresh color saturate hue colorama sum r g b add sub layer blend mult diff mask modulate modulateRepeat modulateRepeatX modulateRepeatY modulateKaleid modulateScrollX modulateScrollY modulateScale modulatePixelate modulateRotate modulateHue out render hush fast smooth ease offset fit a fft setBins setSmooth setCutoff setScale show hide time speed bpm width height mouse o0 o1 o2 o3 s0 s1 s2 s3 Math const let var function return await async'.split(' ');

let b = null, node = null, canvas = null, hydra = null, audio = null, raf = 0, last = 0, begun = false, shown = 0;
let track = null, at = 0, mine = { speed: 0, bpm: 0 }, caught = '';

/** `a` as on the site: the same names and numbers, fed by the app instead of the microphone */
export function makeAudio(host) {
  const screen = el('canvas.code-fft', { width: 100, height: 80, style: 'position:absolute;left:calc(50% - 50px);bottom:26px;display:none;pointer-events:none;z-index:1' });
  host?.append(screen);
  const a = {
    cutoff: 2, smooth: 0.4, scale: 10, max: 15, vol: 0, bins: [], prevBins: [], fft: [], settings: [], canvas: screen, isDrawing: false,
    beat: { holdFrames: 20, threshold: 40, _cutoff: 0, decay: 0.98, _framesSinceBeat: 0 }, onBeat: () => {},
    setBins(n) {
      n = Math.max(1, Math.min(96, n | 0 || 4));
      a.bins = Array(n).fill(0); a.prevBins = Array(n).fill(0); a.fft = Array(n).fill(0);
      a.settings = Array.from({ length: n }, () => ({ cutoff: a.cutoff, scale: a.scale, smooth: a.smooth }));
      a.bins.forEach((_, i) => { globalThis['a' + i] = (scale = 1, offset = 0) => () => (a.fft[i] || 0) * scale + offset; });
    },
    setCutoff(v) { a.cutoff = v; for (const s of a.settings) s.cutoff = v; },
    setSmooth(v) { a.smooth = v; for (const s of a.settings) s.smooth = v; },
    setScale(v) { a.scale = v; for (const s of a.settings) s.scale = v; },
    setMax(v) { a.max = v; },
    show() { a.isDrawing = true; screen.style.display = 'block'; },
    hide() { a.isDrawing = false; screen.style.display = 'none'; },
    /** bands: 96 values 0..255, low to high */
    tick(bands) {
      const n = a.bins.length, per = bands.length / n;
      a.prevBins = a.bins;
      a.bins = a.prevBins.map((was, i) => {
        const from = Math.floor(i * per), to = Math.max(from + 1, Math.floor((i + 1) * per)); let sum = 0; for (let j = from; j < to; j++) sum += bands[j];
        const now = (sum / (to - from) / 255) * 12, k = a.settings[i].smooth; return now * (1 - k) + was * k;
      });
      a.fft = a.bins.map((v, i) => Math.max(0, (v - a.settings[i].cutoff) / a.settings[i].scale));
      let sum = 0; for (const v of bands) sum += v; a.vol = (sum / bands.length / 255) * 100;
      const t = a.beat;
      if (a.vol > t._cutoff && a.vol > t.threshold) { a.onBeat(); t._cutoff = a.vol * 1.2; t._framesSinceBeat = 0; }
      else if (t._framesSinceBeat <= t.holdFrames) t._framesSinceBeat++; else t._cutoff = Math.max(t._cutoff * t.decay, t.threshold);
      if (a.isDrawing) {
        const g = screen.getContext('2d'), w = 100 / n; g.clearRect(0, 0, 100, 80); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 0, 100, 80); g.fillStyle = '#f2a71d';
        a.fft.forEach((v, i) => { const h = Math.min(1, v) * 78; g.fillRect(i * w + 1, 80 - h, Math.max(1, w - 2), h); });
      }
    },
  };
  a.setBins(4);
  return a;
}

/** `?code=` as the site writes it: the programme, percent encoded, then base64, then percent encoded again */
export function fromAddress(address) {
  const q = new URL(address.trim(), SITE).searchParams.get('code');
  if (!q) throw new Error('this address has no ?code= in it. on the site, press share and copy the whole address');
  const code = decodeURIComponent(atob(q.replace(/ /g, '+')));
  if (code.length > 100000) throw new Error('this sketch is too long');
  return code;
}

/** hydra only writes its faults to the console: hear them there */
function catching(fn) {
  const { warn, log } = console;
  const grab = (to) => (...x) => { const s = x.map(String).join(' '); if (/error|could not|does not return|warning/i.test(s)) caught = s; to(...x); };
  console.warn = grab(warn); console.log = grab(log);
  try { return fn(); } finally { console.warn = warn; console.log = log; }
}
const oneLine = (e) => String(e?.message || e).replace(/\s+/g, ' ').slice(0, 240);

async function run(code) {
  if (!hydra) return;
  b.say(''); caught = '';
  // a sketch that never ends would hang the app each time this page opens: leave a mark until it has drawn a frame
  localStorage.setItem(GUARD, b.cur().id);
  try {
    // plain eval keeps functions and variables for the next line; await needs a wrapper
    await catching(() => (0, eval)(/\bawait\b/.test(code) ? `(async () => {\n${code}\n})()` : code));
  } catch (e) { b.say('this does not run: ' + oneLine(e)); }
  setTimeout(() => localStorage.removeItem(GUARD), 100);
}
/** another sketch: a clean desk, then run it, unless it came from elsewhere or hung the app */
function open(s) {
  if (!hydra) return;
  catching(() => hydra.hush()); audio.hide(); audio.setBins(4); audio.setCutoff(2); audio.setScale(10); audio.setSmooth(0.4); audio.onBeat = () => {};
  mine = { speed: 0, bpm: 0 }; globalThis.speed = 1; track = null;
  if (localStorage.getItem(GUARD) === s.id) { localStorage.removeItem(GUARD); return b.say('the app stopped while this sketch was running. read it, then run it'); }
  if (s.unread) return b.say('this sketch is not yours yet: read it, then run it (it can do what the app can)');
  follow(); run(s.code);
}

/** speed, bpm and time from the song, until the sketch sets its own */
function follow() {
  const s = song(), id = s?.id, bpm = s?.bpm || 0, t = S.t || 0;
  if (id !== track || Math.abs(t - at) > 1.5) { hydra.synth.time = t; globalThis.time = t; }
  if (id !== track) {
    for (const [k, v] of [['bpm', bpm || 30], ['speed', bpm ? bpm / 120 : 1]]) if (!mine[k] || globalThis[k] === mine[k]) { mine[k] = v; globalThis[k] = v; hydra.synth[k] = v; }
    track = id;
  }
  at = t;
}
function size() {
  const k = Math.min(window.devicePixelRatio || 1, 1600 / Math.max(1, canvas.clientWidth)), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
  if (w > 0 && h > 0 && (w !== canvas.width || h !== canvas.height)) hydra.synth.setResolution(w, h);
}
/** one frame; dt in milliseconds */
export function frame(dt) {
  const f = listen(); audio.tick(sounding() ? f.bands : new Uint8Array(96));
  follow(); size();
  caught = ''; catching(() => hydra.tick(dt));
  if (caught) b.say(oneLine(caught));
}
function loop(t) {
  raf = requestAnimationFrame(loop);
  const dt = last ? Math.min(100, t - last) : 16; last = t;
  try { frame(dt); } catch (e) { b.say(oneLine(e)); }
  if (t - shown > 500) { shown = t; b.status.textContent = `bpm ${Math.round(globalThis.bpm)}  ·  speed ${(+globalThis.speed || 0).toFixed(2)}  ·  time ${Math.floor(globalThis.time || 0)}`; }
}

const script = () => new Promise((ok, no) => {
  if (globalThis.Hydra) return ok();
  document.head.append(el('script', { src: '/vendor/hydra/hydra-synth.js', onload: ok, onerror: () => no(new Error('the hydra file is missing from the app: build it again')) }));
});
async function make() {
  canvas = el('canvas'); node.append(canvas);
  b = bench(node, { key: 'hydra', examples: EXAMPLES, words: WORDS, comment: '//', run: (code) => run(code), open, more: [
    { id: 'address', name: 'from an address', title: 'a hydra.ojack.xyz address with ?code= in it', fn: (e) => b.ask(e.currentTarget, '', 'paste the address', (v) => {
      try { b.add('from the site', fromAddress(v), { unread: true }); } catch (x) { b.say(x.message.startsWith('this') ? x.message : 'this address cannot be read: copy the whole of it again'); }
    }) },
    { id: 'site', name: 'open the site', title: SITE + ' in the browser', fn: () => ask('open', { url: SITE }).catch((e) => toast(e.message)) },
  ] });
  await script();
  canvas.width = canvas.clientWidth || 1280; canvas.height = canvas.clientHeight || 720;
  hydra = new globalThis.Hydra({ canvas, width: canvas.width, height: canvas.height, detectAudio: false, makeGlobal: true, autoLoop: false, enableStreamCapture: false });
  // hydra adds these to every array in the app; keep them out of loops over arrays
  for (const k of ['fast', 'smooth', 'ease', 'offset', 'fit']) Object.defineProperty(Array.prototype, k, { enumerable: false });
  audio = makeAudio(node); globalThis.a = hydra.synth.a = audio;
  const off = (what) => () => { throw new Error(what); };
  globalThis.loadScript = off('loading scripts from the net is off');
  globalThis.screencap = hydra.synth.screencap = off('saving pictures from here is not possible yet');
  // the app has no leave to use a camera: asking would end it
  for (const s of hydra.s) s.initCam = s.initScreen = off('camera and screen are not open to the app');
}
let making = null;
export async function draw(n) {
  node = n;
  try { await (making ||= make()); } catch (e) { console.error(e); b?.say('hydra does not start: ' + oneLine(e)); return; }
  if (S.page !== 'hydra') return;
  if (!begun) { begun = true; b.start(); }
  cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(loop);
}
export const leave = () => { cancelAnimationFrame(raf); raf = 0; };
/** for tests */
export const engine = () => ({ hydra, audio, b, canvas });

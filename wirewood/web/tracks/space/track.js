// space: spatial audio. Panning, two ears, HRTFs, ambisonics, distance, echoes, a reverb tail,
// measuring a room, sources that wander: the maths of Neurogrande, Sondugrande, openfield and
// Leitner, written by you in JavaScript (and the reverb's heart in C).
//
//   bench.js    the room from above (drag, listen), impulse responses, C through clang
//   run.js      runs your code and hands your functions to the checks (no page: node tests it)
//   spatial.js  the reference maths the checks compare yours with
import { roomBench, irBench, cBench } from './bench.js';
import { MYSTERY, runSpace } from './run.js';
import * as S from './spatial.js';
import { deepLessons, deepPuzzles } from './lessons-deep.js';
import { stageLessons } from './lessons-stage.js';
import { numbers } from '../iron/clang.js';

const C = String.raw;                 // C code keeps its backslashes (\n) as written
const { rad, deg, SR } = S;

// ---------------------------------------------------------------- helpers the checks share
class Hint extends Error {}
const show = v => { try { return JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(4) : x)); } catch (e) { return String(v); } };
/** run a check body; a Hint (or any slip in your code) becomes the "not yet" text */
function attempt(r, body) {
  if (!r || r.ok === false) return r && r.error ? 'Fix this first: ' + r.error : 'Run it first.';
  try { return body(); } catch (e) { return e instanceof Hint ? e.message : 'The check tripped over something: ' + (e.message || e); }
}
function get(r, name, ...args) { const o = r.call(name, ...args); if (o.err) throw new Hint(o.err); return o.v; }
function num(v, what) { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Hint(`${what} gave back ${show(v)}: I wanted a number.`); return v; }
function pair(v, what) {
  if (!v || typeof v.length !== 'number' || v.length !== 2) throw new Hint(`${what} should give back two numbers in square brackets, like [0.5, 0.5]. It gave ${show(v)}.`);
  return [num(+v[0], what), num(+v[1], what)];
}
function list(v, what, n) {
  if (!v || typeof v.length !== 'number') throw new Hint(`${what} should give back a list. It gave ${show(v)}.`);
  if (n != null && v.length !== n) throw new Hint(`${what} should give back ${n} numbers; it gave ${v.length}.`);
  return Array.from(v, x => num(+x, what));
}
const close = (a, b, tol) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
const f2 = x => (Number.isFinite(+x) ? (+x).toFixed(2) : '?'), f3 = x => (Number.isFinite(+x) ? (+x).toFixed(3) : '?');
const dB = g => (g > 1e-6 ? (20 * Math.log10(g)).toFixed(1) + ' dB' : '-∞ dB');
const azOf = sc => S.azimuthOf(sc.sources[0], sc.listener);
const P = (x, y, z = 1.6) => ({ x, y, z });
const sortPts = ps => ps.map(p => [+p.x, +p.y, +(p.z || 0)]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
function samePoints(mine, ref, what) {
  if (!Array.isArray(mine)) throw new Hint(`${what} should give back a list of points like { x: 1, y: 2, z: 3 }.`);
  if (mine.length !== ref.length) throw new Hint(`${what} gave ${mine.length} points; I count ${ref.length}.`);
  const a = sortPts(mine), b = sortPts(ref);
  for (let i = 0; i < a.length; i++) if (!close(a[i], b[i], 1e-6)) return false;
  return true;
}

// sounds for "your maths"
const BURSTS = S.bursts(1.2), CLICKS = S.clicks(1.2);
const panned = (x, [l, r]) => ({ L: S.scaled(x, l), R: S.scaled(x, r) });
/** what your ear maths does to some noise bursts: delays (whole samples) and a low and a high gain per ear */
function earRender(r, az, { level = true } = {}) {
  const lat = Math.asin(S.clamp(Math.sin(az), -1, 1));
  const d = r.fns.delays ? pair(get(r, 'delays', lat), 'delays(az)') : [0, 0];
  const src = level ? BURSTS : CLICKS, [lo, hi] = S.split(src), out = [];
  const th = S.earAngles(az);
  for (let e = 0; e < 2; e++) {
    const gl = level && r.fns.shadow ? num(get(r, 'shadow', th[e], 500), 'shadow') : 1, gh = level && r.fns.shadow ? num(get(r, 'shadow', th[e], 4000), 'shadow') : 1;
    out.push(S.delayed(S.mix(S.scaled(lo, gl * 0.5), S.scaled(hi, gh * 0.5)), Math.max(0, Math.min(200, Math.round(d[e])))));
  }
  return { L: out[0], R: out[1] };
}

// the editor: JavaScript, plus this module's words for Tab to complete
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|break|continue)\b/, 'k'],
  [/\b(?:scene|SR|mystery)\b/, 'v'],
  [/\b\d+(?:\.\d+)?(?:e-?\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const SPACE_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'while', 'Math.sin', 'Math.cos', 'Math.atan2', 'Math.asin', 'Math.acos', 'Math.sqrt', 'Math.pow', 'Math.exp',
    'Math.log10', 'Math.abs', 'Math.round', 'Math.min', 'Math.max', 'Math.PI', 'Math.hypot', 'print', 'scene', 'scene.sources', 'scene.listener', 'scene.room', 'SR', 'ir', 'animate',
    'random', 'gauss', 'mystery', 'rad', 'length', 'push', 'map', 'fill', 'forEach', 'facing'],
  snippets: { for: 'for (let i = 0; i < $; i++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}', anim: 'animate((t, dt) => {\n  $\n})' },
  comment: '//', pairs: '()[]{}""\'\'``',
};

// ---------------------------------------------------------------- code that later steps start from
const RAD = `const rad = d => d * Math.PI / 180     // degrees -> radians (a whole turn is 2π)\n`;
const PAN_LIN = `function pan(p) {\n  return [(1 - p) / 2, (1 + p) / 2]\n}\n`;
const PAN_POW = `function pan(p) {\n  let angle = (p + 1) * Math.PI / 4     // p = -1 -> 0, p = 1 -> a quarter turn (90°)\n  return [Math.cos(angle), Math.sin(angle)]\n}\n`;
const HEADC = `let a = 0.0875     // the radius of a head, in metres\nlet c = 343        // the speed of sound, metres every second\n`;
const ITD = `function itd(az) {\n  return a / c * (az + Math.sin(az))\n}\n`;
const DELAYS = `function delays(az) {\n  let d = Math.round(Math.abs(itd(az)) * SR)\n  if (az > 0) return [0, d]      // from the left: the right ear is late\n  return [d, 0]\n}\n`;
const ALPHA = `function alpha(theta) {\n  return 1.05 + 0.95 * Math.cos(theta / rad(150) * Math.PI)\n}\n`;
const SHADOW = `function shadow(theta, f) {\n  let u = 2 * Math.PI * f / (2 * c / a)\n  return Math.sqrt(1 + (alpha(theta) * u) ** 2) / Math.sqrt(1 + u * u)\n}\n`;
const EARS = `function earAngles(az) {\n  return [Math.acos(Math.sin(az)), Math.acos(-Math.sin(az))]     // [left ear, right ear]\n}\n`;
const ENCODE = `function encode(az, el) {\n  return [1, Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]\n}\n`;
const ROTATE = `function rotate(b, yaw) {\n  let [w, y, z, x] = b\n  return [w, x * Math.sin(yaw) + y * Math.cos(yaw), z, x * Math.cos(yaw) - y * Math.sin(yaw)]\n}\n`;
const DIST = `function dist(p, q) {\n  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)     // Pythagoras in 3-D\n}\n`;
const IMAGES = `function images(s, room) {\n  return [\n    { x: -s.x, y: s.y, z: s.z }, { x: 2 * room.x - s.x, y: s.y, z: s.z },\n    { x: s.x, y: -s.y, z: s.z }, { x: s.x, y: 2 * room.y - s.y, z: s.z },\n    { x: s.x, y: s.y, z: -s.z }, { x: s.x, y: s.y, z: 2 * room.z - s.z },\n  ]\n}\n`;
const ECHOES = `function echoes(src, lis, room, beta) {\n  let d = dist(src, lis)\n  let out = [{ delay: d / 343, gain: 1 / Math.max(1, d) }]\n  for (let p of images(src, room)) {\n    let e = dist(p, lis)\n    out.push({ delay: e / 343, gain: beta / Math.max(1, e) })\n  }\n  return out.sort((p, q) => p.delay - q.delay)\n}\n`;
const JOT = `function jot(len, rt60) {\n  return Math.pow(10, -3 * len / (rt60 * SR))\n}\n`;
const FDN_TOP = `function fdn(rt60, seconds) {
  let lens = [1031, 1327, 1523, 1871]              // four delay lines (no two share a factor)
  let lines = lens.map(len => new Array(len).fill(0))
  let at = [0, 0, 0, 0]                            // where each line reads and writes now
  let g = lens.map(len => jot(len, rt60))
  let out = []
  for (let n = 0; n < seconds * SR; n++) {
    let o = [lines[0][at[0]], lines[1][at[1]], lines[2][at[2]], lines[3][at[3]]]   // what comes out of each line
    // the mixer: a Hadamard matrix, halved, so no energy is made or lost
    let m = [
      (o[0] + o[1] + o[2] + o[3]) / 2,
      (o[0] - o[1] + o[2] - o[3]) / 2,
      (o[0] + o[1] - o[2] - o[3]) / 2,
      (o[0] - o[1] - o[2] + o[3]) / 2,
    ]
    let input = n === 0 ? 1 : 0                    // one click at the very start: the impulse
    for (let k = 0; k < 4; k++) {
`;
const FDN_BOTTOM = `      at[k] = (at[k] + 1) % lens[k]                // step on, and wrap round at the end
    }
    out.push((o[0] + o[1] + o[2] + o[3]) / 4)
  }
  return out
}
`;
const FDN = FDN_TOP + `      lines[k][at[k]] = m[k] * g[k] + input\n` + FDN_BOTTOM;
const SCHROEDER = `function schroeder(h) {\n  let e = new Array(h.length).fill(0)\n  let sum = 0\n  for (let i = h.length - 1; i >= 0; i--) {\n    sum += h[i] * h[i]\n    e[i] = sum\n  }\n  return e.map(v => 10 * Math.log10(v / e[0]))\n}\n`;
const RT60 = `function rt60(h) {\n  let d = schroeder(h)\n  let a = -1, b = -1\n  for (let i = 0; i < d.length; i++) {\n    if (a < 0 && d[i] <= -5) a = i\n    if (d[i] <= -25) { b = i; break }\n  }\n  return 3 * (b - a) / SR\n}\n`;
const OU = `function ou(x, mean, theta, sigma, dt, g) {\n  return x + theta * (mean - x) * dt + sigma * Math.sqrt(dt) * g\n}\n`;
const SPRING = `function spring(s, dt, g, drive) {\n  let v = s.v + (-1.2 * s.x - 0.8 * s.v) * dt + drive * Math.sqrt(dt) * g\n  return { x: s.x + v * dt, v: v }\n}\n`;

const C_FDN_TOP = C`#include "wirewood.h"

#define N 4
static const int len[N] = { 1031, 1327, 1523, 1871 };
static float line[N][2048];          /* the delay lines (each long enough) */
static int at[N];                    /* where each one reads and writes now */
static float g[N];                   /* each line's gain (Jot) */

float sound(long n)
{
    if (n == 0)
        for (int k = 0; k < N; k++) g[k] = powf(10.0f, -3.0f * len[k] / (1.5f * SR));

    float o[N];
    for (int k = 0; k < N; k++) o[k] = line[k][at[k]];

    float m[N] = {
        (o[0] + o[1] + o[2] + o[3]) * 0.5f,
        (o[0] - o[1] + o[2] - o[3]) * 0.5f,
        (o[0] + o[1] - o[2] - o[3]) * 0.5f,
        (o[0] - o[1] - o[2] + o[3]) * 0.5f,
    };
    float in = (n == 0) ? 1.0f : 0.0f;
    for (int k = 0; k < N; k++) {
`;
const C_FDN_BOTTOM = C`        at[k] = (at[k] + 1) % len[k];
    }
    return (o[0] + o[1] + o[2] + o[3]) * 0.5f;
}
`;
const C_FDN = C_FDN_TOP + C`        line[k][at[k]] = m[k] * g[k] + in;
` + C_FDN_BOTTOM;

// probes (what the room bench shows as you drag)
const panProbe = name => (r, sc) => {
  const az = azOf(sc), p = S.panFromAz(az);
  const g = name === 'panFor' ? pair(get(r, 'panFor', sc.sources[0], sc.listener), 'panFor') : pair(get(r, 'pan', p), 'pan(p)');
  const pw = g[0] * g[0] + g[1] * g[1];
  return [['azimuth', Math.round(deg(az)) + '°'], ['p', f2(p), p], ['left', f3(g[0]) + ' · ' + dB(g[0]), g[0]], ['right', f3(g[1]) + ' · ' + dB(g[1]), g[1]], ['power L² + R²', f3(pw) + ' · ' + dB(Math.sqrt(pw)), Math.min(1, pw)]];
};
const panRender = name => (r, sc) => panned(BURSTS, name === 'panFor' ? pair(get(r, 'panFor', sc.sources[0], sc.listener), 'panFor') : pair(get(r, 'pan', S.panFromAz(azOf(sc))), 'pan'));
function earProbe(r, sc) {
  const az = azOf(sc), lat = Math.asin(S.clamp(Math.sin(az), -1, 1)), rows = [['azimuth', Math.round(deg(az)) + '°'], ['folded to the front', Math.round(deg(lat)) + '°']];
  if (r.fns.itd) { const t = num(get(r, 'itd', lat), 'itd'); rows.push(['ITD', Math.round(t * 1e6) + ' µs', t / 0.00066]); }
  if (r.fns.delays) { const d = pair(get(r, 'delays', lat), 'delays'); rows.push(['late by (samples)', `L ${d[0]} · R ${d[1]}`]); }
  if (r.fns.shadow) {
    const th = S.earAngles(az);
    for (const f of [500, 4000]) { const l = num(get(r, 'shadow', th[0], f), 'shadow'), rr = num(get(r, 'shadow', th[1], f), 'shadow'); rows.push([`ILD at ${f} Hz`, (20 * Math.log10(l / rr)).toFixed(1) + ' dB', S.clamp(20 * Math.log10(l / rr) / 15, -1, 1)]); }
  }
  return rows;
}
const ambiProbe = (r, sc) => {
  const az = azOf(sc), b = list(get(r, 'encode', az, 0), 'encode', 4);
  const rows = ['W', 'Y', 'Z', 'X'].map((n, i) => [n + (i ? '' : ' (all round)'), f3(b[i]), b[i]]);
  if (r.fns.rotate) { const q = list(get(r, 'rotate', b, rad(90)), 'rotate', 4); rows.push(['turned 90° left, it is at', Math.round(deg(Math.atan2(q[1], q[3]))) + '°']); }
  return rows;
};
const SQUARE = [rad(45), rad(135), rad(-135), rad(-45)], EIGHT = S.ring(8, 0);

export default {
  id: 'space', name: 'space', tagline: 'spatial audio: panning, ambisonics, rooms', glyph: '◎', color: '#c6b8f0', ink: '#14101e', order: 15, hp: 10,
  lang: 'space',
  css: 'tracks/space/style.css',
  languages: { space: SPACE_LANG },
  about: `<p>Where is a sound? Your two ears answer that from almost nothing: one ear hears it a little late,
    a little quieter, a little duller, and the room adds a thousand echoes after it. This module writes those
    clues as code, one at a time, until you can put a sound anywhere round a listener and build the room it's in.</p>
    <p>You'll pan with the equal-power law, compute the time and level differences between two ears, make a toy
    <b>HRTF</b>, encode and turn a whole scene in <b>ambisonics</b> (W Y Z X), push sources far away, bounce them off
    walls with image sources, grow a reverb tail out of four delay lines (in JavaScript, then in C), measure a room
    from its echo, and let sources wander on a leash. It's the maths inside your own <b>Neurogrande</b>
    (Spatial.h, Room.h), <b>Sondugrande</b>, <b>openfield</b> and <b>Leitner</b>.</p>
    <p>The bench is a room seen from above: drag the sources and yourself, and listen (headphones on).</p>`,
  benches: { room: roomBench, ir: irBench, cfdn: cBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'pan', title: 'left, right, and the hole in the middle', minutes: 12, bench: 'room',
      chapter: 'one listener', chapterNote: 'panning, ears and ambisonics',
      blurb: 'two speakers, one phantom sound; linear and equal-power pan laws; from an angle to a pan',
      steps: [
        {
          view: { sources: 1, arc: true },
          say: `<p>Two speakers, one sound. Play it equally loud from both and you don't hear two sounds: you hear
            one, floating in the middle between them. That floating sound is a <b>phantom image</b>. Make the left one
            louder and the phantom slides left. That's all <b>panning</b> is: two volumes.</p>
            <p>On the right is a room from above. The white head is you, nose pointing <b>ahead</b> (up the
            screen); the yellow dot is a sound. Drag either one. The number beside the dot is its <b>azimuth</b>:
            the angle round from your nose to the sound, in degrees. 0° is straight ahead, +90° is your left ear,
            -90° your right, 180° behind. (Angles go round to the <i>left</i>: that's the habit of the ambisonics
            you'll meet later, and of maths.)</p>`,
        },
        {
          view: { sources: 1, arc: true }, probe: panProbe('pan'), render: panRender('pan'),
          say: `<p>A <b>pan</b> position <code>p</code> goes from -1 (all left) through 0 (the middle) to +1 (all right).
            A function turns it into two gains, one per speaker. A <b>gain</b> is a number you multiply a sound by:
            1 leaves it alone, 0.5 halves it, 0 silences it.</p>
            <p>A JavaScript function can give back two numbers at once in square brackets, like a little list:
            <code>return [0.5, 0.5]</code>.</p>
            <p>The simplest law is a straight line (<b>linear</b>): left goes down as right goes up, always adding to 1.</p>
            <pre>left  = (1 - p) / 2
right = (1 + p) / 2</pre>`,
          task: `Write <code>pan(p)</code> with the linear law. Run it, then drag the dot and watch the chips; <b>▶ your maths</b> plays it.`,
          code: `// p goes from -1 (all left) to +1 (all right); 0 is the middle.
// give back two gains: [left, right]
function pan(p) {
  return [1, 1]
}

print(pan(-1), pan(0), pan(1))
`,
          check: r => attempt(r, () => {
            const a = pair(get(r, 'pan', -1), 'pan(-1)'), b = pair(get(r, 'pan', 1), 'pan(1)'), m = pair(get(r, 'pan', 0.5), 'pan(0.5)');
            if (!close(a, [1, 0], 1e-6)) return `pan(-1) should be all left, [1, 0]. It's ${show(a)}.`;
            if (!close(b, [0, 1], 1e-6)) return `pan(1) should be all right, [0, 1]. It's ${show(b)}.`;
            return close(m, [0.25, 0.75], 1e-6) ? true : `pan(0.5) should be [0.25, 0.75] with the straight-line law. It's ${show(m)}.`;
          }),
          hints: ['Replace <code>[1, 1]</code> with <code>[(1 - p) / 2, (1 + p) / 2]</code>.'],
          solution: `function pan(p) {\n  return [(1 - p) / 2, (1 + p) / 2]\n}\n\nprint(pan(-1), pan(0), pan(1))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: panProbe('pan'), render: panRender('pan'), code: PAN_LIN + `\nprint(pan(0))\n`,
          say: `<p>Drag the dot from far left to far right and listen. In the middle the sound seems to sink back a little.
            The chip called <b>power</b> says why.</p>
            <p>What we hear as loudness follows the <b>power</b> of a sound, and power goes with the gain <i>squared</i>
            (times itself). The two speakers' powers add: <code>left² + right²</code>. At the edges that's
            <code>1² + 0² = 1</code>. In the middle it's <code>0.5² + 0.5² = 0.5</code>: half the power.</p>
            <p>A <b>decibel</b> (dB) is a way to say how much louder or quieter, on a scale that follows the ear: every
            -6 dB halves a gain, -3 dB halves the power.</p>`,
          quiz: { q: 'With the linear law, how much quieter is a sound in the middle than at one side?', options: ['not at all', 'about 3 dB (half the power)', 'about 6 dB', 'it\'s silent'], answer: 1,
            why: 'Half the power is -3 dB: the famous hole in the middle.', wrong: { 0: 'Look at the power chip as you drag: it isn\'t 1 everywhere.', 2: '-6 dB would be half the <i>gain</i> in one speaker; here the two powers add up to half.' } },
        },
        {
          view: { sources: 1, arc: true }, probe: panProbe('pan'), render: panRender('pan'),
          say: `<p>The fix is to keep <code>left² + right²</code> at 1 everywhere: the <b>equal-power</b> (or constant-power) law.</p>
            <p>There's a pair of numbers that always does that: the <b>cosine</b> and <b>sine</b> of an angle. Walk round a
            circle of radius 1: how far across you are is the cosine (<code>Math.cos</code>), how far up is the sine
            (<code>Math.sin</code>). And Pythagoras says <code>cos² + sin² = 1</code>, for every angle.</p>
            <p>So turn <code>p</code> into an angle from 0 to a quarter turn. Angles in JavaScript are in <b>radians</b>:
            a whole turn is <code>2 * Math.PI</code> (π, about 3.14), a quarter turn is <code>Math.PI / 2</code>.</p>
            <pre>angle = (p + 1) * π / 4        p = -1 → 0,  p = 0 → π/4 (45°),  p = 1 → π/2
left  = cos(angle)
right = sin(angle)</pre>`,
          task: `Change <code>pan</code> to the equal-power law. In the middle both gains should be about 0.707 (-3 dB each), and the power chip should stay at 1.`,
          code: PAN_LIN + `\nprint(pan(-1), pan(0), pan(1))\n`,
          check: r => attempt(r, () => {
            for (let p = -1; p <= 1.0001; p += 0.25) {
              const g = pair(get(r, 'pan', p), `pan(${p})`), pw = g[0] * g[0] + g[1] * g[1];
              if (Math.abs(pw - 1) > 0.01) return `At p = ${p} the power is ${f3(pw)}; it should be 1 everywhere. cos and sin of one angle do that.`;
            }
            const a = pair(get(r, 'pan', -1), 'pan(-1)'), m = pair(get(r, 'pan', 0), 'pan(0)');
            if (!close(a, [1, 0], 0.001)) return `pan(-1) should still be all left: [1, 0]. It's ${show(a)}.`;
            return close(m, [Math.SQRT1_2, Math.SQRT1_2], 0.002) ? true : `pan(0) should be about [0.707, 0.707]. It's ${show(m)}.`;
          }),
          hints: ['<code>let angle = (p + 1) * Math.PI / 4</code>', 'Then <code>return [Math.cos(angle), Math.sin(angle)]</code>.'],
          solution: PAN_POW + `\nprint(pan(-1), pan(0), pan(1))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: panProbe('panFor'), render: panRender('panFor'),
          say: `<p>Now let the room decide <code>p</code>. A point in the scene has an <code>x</code> (metres ahead) and a
            <code>y</code> (metres to the left), measured from the room's back-right corner. You, the listener, have
            them too, plus <code>facing</code>: which way your nose points (0 = up the screen).</p>
            <p><code>Math.atan2(y, x)</code> is the angle-finder: give it how far left and how far ahead, it gives
            back the angle in radians. Take away where you're facing and you have the source's azimuth.</p>
            <p>The sine of the azimuth is +1 at your left ear and -1 at your right: just the opposite way round from
            <code>p</code>. So <code>p = -Math.sin(az)</code>.</p>`,
          task: `Write <code>panFor(src, lis)</code>: the azimuth of <code>src</code> seen from <code>lis</code>, turned into <code>pan( )</code>'s two gains. Then drag the dot all round you, behind too.`,
          code: PAN_POW + `
// src and lis are points: { x, y } (and lis.facing, in radians)
function panFor(src, lis) {
  let az = 0      // the angle from lis's nose to src
  return pan(-Math.sin(az))
}

print(panFor(scene.sources[0], scene.listener))
`,
          check: r => attempt(r, () => {
            const L = { x: 0, y: 0, facing: 0 };
            const ahead = pair(get(r, 'panFor', P(3, 0), L), 'panFor'), left = pair(get(r, 'panFor', P(0, 2), L), 'panFor'), br = pair(get(r, 'panFor', P(-1, -1), L), 'panFor');
            if (!close(ahead, [Math.SQRT1_2, Math.SQRT1_2], 0.01)) return `A source straight ahead should land in the middle (about [0.707, 0.707]); I got ${show(ahead)}. Use Math.atan2(src.y - lis.y, src.x - lis.x).`;
            if (!close(left, [1, 0], 0.01)) return `A source at your left ear should be all left, [1, 0]; I got ${show(left)}.`;
            if (!(br[1] > br[0])) return `A source behind you on the right should be louder on the right; I got ${show(br)}.`;
            const turned = pair(get(r, 'panFor', P(0, 2), { x: 0, y: 0, facing: Math.PI / 2 }), 'panFor');
            return close(turned, [Math.SQRT1_2, Math.SQRT1_2], 0.01) ? true : `When you face left (facing = π/2), a source on your left is straight ahead of you: the middle. I got ${show(turned)}. Take lis.facing away from the angle.`;
          }),
          hints: ['<code>let az = Math.atan2(src.y - lis.y, src.x - lis.x) - lis.facing</code>'],
          solution: PAN_POW + `\nfunction panFor(src, lis) {\n  let az = Math.atan2(src.y - lis.y, src.x - lis.x) - lis.facing\n  return pan(-Math.sin(az))\n}\n\nprint(panFor(scene.sources[0], scene.listener))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: panProbe('panFor'), render: panRender('panFor'),
          code: PAN_POW + `\nfunction panFor(src, lis) {\n  let az = Math.atan2(src.y - lis.y, src.x - lis.x) - lis.facing\n  return pan(-Math.sin(az))\n}\n`,
          say: `<p>Drag the dot behind you. A sound at 150° comes out exactly like one at 30°: stereo has no "behind",
            only a line between two speakers. That's the limit this whole module climbs over.</p>
            <p><b>Leitner</b> plays with the line on purpose: after Bernhard Leitner's Ton-Raum pieces it
            <i>switches</i> a sound from loudspeaker to loudspeaker, so the sound draws figures through the room. Between
            two neighbouring speakers it still needs a law like yours, so the jump in level doesn't make a hole.</p>
            <p>Try <b>▶ real HRTF</b> too: the web engine's own measured head. Same position, but it can do behind.
            Why it can is the next two lessons.</p>`,
        },
      ],
      outro: `Two gains and a circle: the equal-power law. Every mixer's pan knob does this, and so does each pair of neighbouring speakers in a ring.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'ears', title: 'two ears: a little late, a little quieter', minutes: 15, bench: 'room',
      blurb: 'ITD (Woodworth) and ILD (Brown & Duda\'s head shadow); why headphones sound inside your head',
      steps: [
        {
          view: { sources: 1, arc: true }, probe: earProbe,
          say: `<p>Your ears are on either side of a head about 17.5 cm wide. A sound from the left reaches the left
            ear first and the right ear a moment later, after going round your head. The gap is the <b>ITD</b>,
            the <b>interaural time difference</b> ("interaural": between the ears). It's tiny: at most about
            0.66 ms (milliseconds, thousandths of a second), yet you hear differences of 10 µs (microseconds, millionths).</p>
            <p>The head is also in the way: the far ear is in its <b>shadow</b>, so it gets the sound quieter, the high
            notes most of all (low waves bend round a head easily; short high ones don't). That's the <b>ILD</b>,
            the <b>interaural level difference</b>.</p>
            <p>Lord Rayleigh put the two together in 1907 (the <i>duplex theory</i>): time for the lows, level for the highs.</p>`,
        },
        {
          view: { sources: 1, arc: true }, probe: earProbe,
          say: `<p>Woodworth's formula, from 1938, treats the head as a ball of radius <code>a</code>. For a sound at azimuth
            <code>az</code> (radians, between -90° and +90°), the extra path to the far ear is a straight bit plus a bit
            round the curve, so</p>
            <pre>ITD = (a / c) × (az + sin(az))</pre>
            <p>with <code>c</code> the speed of sound, 343 metres a second. It's positive when the sound is on the left:
            the left ear hears it first. Neurogrande's binaural decoder uses exactly this.</p>
            <p>The starter has <code>rad( )</code> for you: an <b>arrow function</b>, a short way to write a function.
            <code>d => d * Math.PI / 180</code> means "take d, give back d × π / 180", degrees into radians.</p>`,
          task: `Write <code>itd(az)</code>. At 90° it should be about 656 µs. Drag the dot: the ITD chip follows it.`,
          code: RAD + HEADC + `
// az: the azimuth in radians, from -90° to +90°. + means left.
// give back the ITD in seconds (+ when the left ear hears it first)
function itd(az) {
  return 0
}

print(itd(rad(90)) * 1000000, 'microseconds')
`,
          check: r => attempt(r, () => {
            for (const d of [0, 15, 45, 90, -30, -90]) {
              const v = num(get(r, 'itd', rad(d)), `itd(rad(${d}))`);
              if (Math.abs(v - S.itd(rad(d))) > 2e-7) return `itd(rad(${d})) gave ${Math.round(v * 1e6)} µs; Woodworth says ${Math.round(S.itd(rad(d)) * 1e6)} µs. (a / c) * (az + Math.sin(az)).`;
            }
            return true;
          }),
          hints: ['<code>return a / c * (az + Math.sin(az))</code>'],
          solution: RAD + HEADC + ITD + `\nprint(itd(rad(90)) * 1000000, 'microseconds')\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: earProbe, render: (r, sc) => earRender(r, azOf(sc), { level: false }),
          say: `<p>A computer can only delay a sound by whole <b>samples</b> (here 48000 a second, called <code>SR</code>,
            the sample rate), unless it does extra work to slide between them. One sample is about 21 µs, so the
            biggest ITD is about 31 samples.</p>
            <p>Give back how late each ear is, <code>[left, right]</code>: the near ear isn't late at all, the far one by
            the ITD in samples. <code>Math.abs</code> drops a minus sign; <code>Math.round</code> rounds to a whole number.</p>`,
          task: `Write <code>delays(az)</code>. Then put headphones on and press <b>▶ your maths</b>: clicks that differ <i>only</i> in time. Drag the dot and hear them move.`,
          code: RAD + HEADC + ITD + `
// give back [left, right]: how many samples late each ear is
function delays(az) {
  let d = 0           // the ITD in samples, without its sign
  return [0, 0]
}

print(delays(rad(90)), delays(rad(-45)))
`,
          check: r => attempt(r, () => {
            for (const d of [90, 45, 10, -20, -90]) {
              const v = pair(get(r, 'delays', rad(d)), `delays(rad(${d}))`), want = S.earDelays(rad(d));
              if (!close(v, want, 0.01)) return `delays(rad(${d})) gave ${show(v)}; I want ${show(want)} (the ${d > 0 ? 'right' : 'left'} ear is the late one).`;
            }
            return true;
          }),
          hints: ['<code>let d = Math.round(Math.abs(itd(az)) * SR)</code>', 'Then <code>if (az > 0) return [0, d]</code> and otherwise <code>return [d, 0]</code>.'],
          solution: RAD + HEADC + ITD + DELAYS + `\nprint(delays(rad(90)), delays(rad(-45)))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: earProbe, render: (r, sc) => earRender(r, azOf(sc)),
          say: `<p>Now the shadow. Brown and Duda (1998) found a tiny filter that copies a ball's shadow well: one
            <b>pole</b> and one <b>zero</b> (the two simplest building blocks of a filter: one makes a slope, one
            stops it). Its gain at a frequency <code>f</code>:</p>
            <pre>u    = 2π f / (2 c / a)                  how high f is, for a head this size
gain = √(1 + (α u)²) / √(1 + u²)</pre>
            <p><code>α</code> (alpha) depends on <code>theta</code>: the angle between the sound and the ear's own
            direction. Straight into the ear (theta = 0), α = 2 and the highs get up to 6 dB louder. On the far side
            α drops to 0.1 and the highs fall away by 20 dB. At low frequencies <code>u</code> is tiny and the gain is
            about 1 either way. <code>alpha</code> is written for you.</p>
            <p>New JavaScript: <code>x ** 2</code> is x to the power 2 (x × x); <code>Math.sqrt</code> is the square root (√).</p>`,
          task: `Finish <code>shadow(theta, f)</code>. The chips show the ILD at 500 Hz and 4 kHz; <b>▶ your maths</b> now adds the level difference.`,
          code: RAD + HEADC + ITD + DELAYS + `
// theta: the angle between the sound and this ear's own direction
// (0 = straight into the ear, π = the far side of the head)
function alpha(theta) {
  return 1.05 + 0.95 * Math.cos(theta / rad(150) * Math.PI)
}

function shadow(theta, f) {
  let u = 2 * Math.PI * f / (2 * c / a)
  return 1
}

print(shadow(0, 4000), shadow(Math.PI, 4000), shadow(Math.PI, 200))
`,
          check: r => attempt(r, () => {
            for (const [t, f] of [[0, 4000], [Math.PI, 4000], [Math.PI / 2, 1000], [Math.PI, 200], [rad(30), 8000]]) {
              const v = num(get(r, 'shadow', t, f), 'shadow'), want = S.shadow(t, f);
              if (Math.abs(v - want) > 1e-4) return `shadow(${f3(t)}, ${f}) gave ${f3(v)}; Brown and Duda say ${f3(want)}. Math.sqrt(1 + (alpha(theta) * u) ** 2) / Math.sqrt(1 + u * u)`;
            }
            return true;
          }),
          hints: ['<code>return Math.sqrt(1 + (alpha(theta) * u) ** 2) / Math.sqrt(1 + u * u)</code>'],
          solution: RAD + HEADC + ITD + DELAYS + ALPHA + SHADOW + `\nprint(shadow(0, 4000), shadow(Math.PI, 4000), shadow(Math.PI, 200))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: earProbe, render: (r, sc) => earRender(r, azOf(sc)),
          code: RAD + HEADC + ITD + DELAYS + ALPHA + SHADOW,
          say: `<p>Run this and listen with <b>▶ your maths</b> in headphones, dragging the dot round. It moves left and right
            convincingly... and yet it sits <i>inside</i> your head, somewhere between your ears. Then press
            <b>▶ real HRTF</b>.</p>`,
          quiz: { q: 'Why does a sound made only of time and level differences feel inside your head?',
            options: ['the ITD is too small', 'it has none of the colouring your outer ears, shoulders and the room add, and it doesn\'t change when you turn your head', 'headphones are too close to the ear', 'the sample rate is too low'],
            answer: 1,
            why: 'Out in the world every sound arrives coloured by your pinnae (the folds of the outer ear), bounced off your shoulders, wrapped in a room, and it shifts when you move your head. Without those, the brain files it under "in here". That colouring is the HRTF: the next lesson.',
            wrong: { 0: 'It\'s the right size: you hear it move left and right.', 2: 'Close, but the closeness only matters because the clues it would carry are missing.', 3: '48000 a second is plenty for 21 µs steps.' } },
        },
      ],
      outro: `Woodworth's ITD and Brown & Duda's head shadow: the two numbers your brain uses most, and the start of Neurogrande's binaural decoder.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'hrtf', title: 'your ears as filters: HRTF and binaural', minutes: 15, bench: 'room',
      blurb: 'convolution, a head-related impulse response pair, the cone of confusion',
      steps: [
        {
          view: { sources: 1, arc: true },
          say: `<p>Everything your head does to a sound from one direction, on its way into each ear canal, can be caught
            in one measurement: the <b>HRTF</b>, the <b>head-related transfer function</b>. "Transfer function" means:
            what happens to each frequency on the way through. Its twin in time is the <b>HRIR</b>, the
            <b>head-related impulse response</b>: what arrives at each ear when the sound is a single click.</p>
            <p>People measure them with tiny microphones in the ears of a dummy head (KEMAR is the famous one) or of a
            real person, from hundreds of directions. Play any sound through the left and right HRIR for a direction and
            you get <b>binaural</b> sound: two channels that, in headphones, seem to come from that direction.</p>
            <p>To "play a sound through" an impulse response is called <b>convolution</b>. You'll write it.</p>`,
        },
        {
          view: { sources: 1 },
          say: `<p>Convolution sounds grand and is very simple. An impulse response <code>h</code> is what one click turns into.
            A sound <code>x</code> is just a row of clicks of different sizes. So every sample of <code>x</code> starts its
            own copy of <code>h</code>, scaled by that sample, starting where that sample is, and the answer is all the
            copies added up.</p>
            <pre>x = [1, 0, 0.5]      h = [1, -1]
copy for x[0]:  1, -1
copy for x[2]:          0.5, -0.5
together:       1, -1,  0.5, -0.5</pre>
            <p>That's two loops, one inside the other: for each <code>i</code> in <code>x</code>, for each <code>j</code>
            in <code>h</code>, add <code>x[i] * h[j]</code> into <code>out[i + j]</code>. (<code>+=</code> means "add to
            what's there".)</p>`,
          task: `Finish <code>convolve(x, h)</code>.`,
          code: `function convolve(x, h) {
  let out = new Array(x.length + h.length - 1).fill(0)    // a row of zeros, long enough
  for (let i = 0; i < x.length; i++) {
    // for each j in h: add x[i] * h[j] into out[i + j]
  }
  return out
}

print(convolve([1, 0, 0.5], [1, -1]))      // want [1, -1, 0.5, -0.5]
`,
          check: r => attempt(r, () => {
            for (const [x, hh] of [[[1, 0, 0.5], [1, -1]], [[0.2, 0.4, -1, 0, 3], [0.5, 0.25, 0.125]], [[1], [0, 0, 1]]]) {
              const v = list(get(r, 'convolve', x, hh), 'convolve'), want = Array.from(S.convolve(x, hh));
              if (!close(v, want, 1e-6)) return `convolve(${show(x)}, ${show(hh)}) gave ${show(v)}; I want ${show(want)}.`;
            }
            return true;
          }),
          hints: ['Inside the first loop: <code>for (let j = 0; j &lt; h.length; j++) {</code> … <code>}</code>', '…and inside that: <code>out[i + j] += x[i] * h[j]</code>'],
          solution: `function convolve(x, h) {\n  let out = new Array(x.length + h.length - 1).fill(0)\n  for (let i = 0; i < x.length; i++) {\n    for (let j = 0; j < h.length; j++) {\n      out[i + j] += x[i] * h[j]\n    }\n  }\n  return out\n}\n\nprint(convolve([1, 0, 0.5], [1, -1]))\n`,
        },
        {
          view: { sources: 1, arc: true },
          pair: (r, sc) => get(r, 'hrir', azOf(sc)),
          render: (r, sc) => { const [hl, hr] = get(r, 'hrir', azOf(sc)); return { L: S.convolve(BURSTS, Float32Array.from(hl)), R: S.convolve(BURSTS, Float32Array.from(hr)) }; },
          say: `<p>Now a toy HRIR pair from what you already have. For each ear: a spike, late by that ear's delay, as tall as
            the head shadow lets through at 3 kHz. Then the <b>pinna</b> (the folds of your outer ear) adds a small upside-down
            copy a moment later: a reflection off the folds. Four samples (83 µs) later, it cancels sound near 6 kHz: a
            <b>notch</b>, the kind of dip real ears have, which moves as a sound goes up or down.</p>
            <p>Behind you, the ITD formula needs folding to the front: <code>Math.asin(Math.sin(az))</code> turns 150°
            into 30° (why that's fine is the next step).</p>`,
          task: `Finish <code>hrir(az)</code>: in each ear's list, <code>g</code> at index <code>d[e]</code> and <code>-0.35 * g</code> four places later. The two ears' responses are drawn under the room as you drag.`,
          code: RAD + HEADC + ITD + DELAYS + ALPHA + SHADOW + EARS + `
// a toy head-related impulse response: [left ear, right ear], 64 samples each
function hrir(az) {
  let d = delays(Math.asin(Math.sin(az)))     // fold behind onto the front
  let th = earAngles(az)
  let both = []
  for (let e = 0; e < 2; e++) {                // e = 0: left ear, e = 1: right ear
    let h = new Array(64).fill(0)
    let g = shadow(th[e], 3000)
    // your turn: the spike and the pinna echo
    both.push(h)
  }
  return both
}

print(hrir(rad(60)))
`,
          check: r => attempt(r, () => {
            for (const d of [0, 40, -70, 90, 150]) {
              const v = get(r, 'hrir', rad(d)), want = S.toyHrir(rad(d));
              if (!v || v.length !== 2) return 'hrir(az) should give back two lists: [left, right].';
              for (let e = 0; e < 2; e++) {
                const got = list(v[e], 'hrir', 64);
                if (!close(got, Array.from(want[e]), 1e-4)) return `At ${d}° the ${e ? 'right' : 'left'} ear isn't right yet: a spike of g at index d[${e}] (${S.earDelays(Math.asin(Math.sin(rad(d))))[e]}), and -0.35 * g at d[${e}] + 4.`;
              }
            }
            return true;
          }),
          hints: ['<code>h[d[e]] = g</code>', '<code>h[d[e] + 4] = -0.35 * g</code>'],
          solution: RAD + HEADC + ITD + DELAYS + ALPHA + SHADOW + EARS + `\nfunction hrir(az) {\n  let d = delays(Math.asin(Math.sin(az)))\n  let th = earAngles(az)\n  let both = []\n  for (let e = 0; e < 2; e++) {\n    let h = new Array(64).fill(0)\n    let g = shadow(th[e], 3000)\n    h[d[e]] = g\n    h[d[e] + 4] = -0.35 * g\n    both.push(h)\n  }\n  return both\n}\n\nprint(hrir(rad(60)))\n`,
        },
        {
          view: { sources: 1, arc: true },
          say: `<p>Listen: <b>▶ your maths</b> is noise through your toy HRIR; <b>▶ real HRTF</b> is the same noise through
            the measured set built into the web engine (Web Audio's <code>PannerNode</code>). Drag the dot to the front, the
            side, behind. Yours moves; the real one has more body, and often feels further out.</p>
            <p>A measured HRIR has hundreds of samples of tiny echoes from every fold of the ear and the shoulders. Each
            person's are a little different, which is why someone else's HRTF can feel slightly wrong to you.</p>`,
          pair: (r, sc) => get(r, 'hrir', azOf(sc)),
          render: (r, sc) => { const [hl, hr] = get(r, 'hrir', azOf(sc)); return { L: S.convolve(BURSTS, Float32Array.from(hl)), R: S.convolve(BURSTS, Float32Array.from(hr)) }; },
          code: RAD + HEADC + ITD + DELAYS + ALPHA + SHADOW + EARS + `\nfunction hrir(az) {\n  let d = delays(Math.asin(Math.sin(az)))\n  let th = earAngles(az)\n  let both = []\n  for (let e = 0; e < 2; e++) {\n    let h = new Array(64).fill(0)\n    let g = shadow(th[e], 3000)\n    h[d[e]] = g\n    h[d[e] + 4] = -0.35 * g\n    both.push(h)\n  }\n  return both\n}\n`,
          quiz: { q: 'A sound at 30° (front left) and one at 150° (back left): which clue can\'t tell them apart?',
            options: ['the ITD', 'the pinna\'s colouring', 'turning your head a little'], answer: 0,
            why: 'Both are the same distance closer to the left ear, so the time difference is identical. Every direction on a cone round the ear-to-ear line shares one ITD: the <b>cone of confusion</b>. The pinna (which faces forward) and moving your head break the tie; a real binaural renderer with head tracking keeps the scene still while you turn.',
            wrong: { 1: 'The pinna faces forward, so it colours a sound from behind differently: that\'s one of the clues that does work.', 2: 'Turn right and a front sound moves left, a back one moves right: that settles it at once.' } },
        },
        {
          view: { sources: 1, arc: true },
          say: `<p>How Neurogrande does binaural: it doesn't keep one HRIR per source. It first builds the whole scene in
            ambisonics (next lesson), decodes that to a sphere of <b>virtual loudspeakers</b> (points spread evenly on a
            Fibonacci sphere), and plays each virtual speaker through Brown and Duda's filters: Woodworth's delay, the
            one-pole/one-zero head shadow you just wrote, and an elevation-dependent pinna notch.</p>
            <p>So a few fixed filters serve any number of moving sources. Moving a source only changes numbers in the
            scene, never the filters.</p>`,
        },
      ],
      outro: `Convolution, an HRIR pair, and the cone of confusion. Real HRTFs are the same idea with a few hundred taps.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'ambi', title: 'a sphere of sound: ambisonics', minutes: 18, bench: 'room',
      blurb: 'W Y Z X (ACN, SN3D), turning a whole scene, decoding to speakers, higher orders',
      steps: [
        {
          view: { sources: 1, arc: true },
          say: `<p>Panning writes signals <i>for speakers</i>. <b>Ambisonics</b> writes down the <i>sound field</i> at one
            point instead, the way a special microphone would hear it, and works out the speakers later. Any layout,
            or headphones, from the same recording.</p>
            <p>First order uses four signals, four ways of listening:</p>
            <table><tr><td><b>W</b></td><td>all round: an omni microphone, the same from everywhere</td></tr>
            <tr><td><b>X</b></td><td>a figure-8 pointing ahead: + from the front, - from behind</td></tr>
            <tr><td><b>Y</b></td><td>a figure-8 pointing left: + from the left, - from the right</td></tr>
            <tr><td><b>Z</b></td><td>a figure-8 pointing up</td></tr></table>
            <p>Those shapes are <b>spherical harmonics</b>: patterns drawn on a sphere, like the ways a balloon can wobble.
            Order 0 is a ball (W); order 1 is three figure-8s. Higher orders add finer petals.</p>`,
        },
        {
          view: { sources: 1, arc: true }, probe: ambiProbe,
          say: `<p>To <b>encode</b> a sound at azimuth <code>az</code> and elevation <code>el</code> (up is +), multiply it by
            what each pattern says for that direction:</p>
            <pre>W = 1
Y = sin(az) cos(el)
Z = sin(el)
X = cos(az) cos(el)</pre>
            <p>Two agreements make files work everywhere. <b>ACN</b> (Ambisonic Channel Number) puts the channels in the
            order <b>W, Y, Z, X</b> (channel <code>n(n+1)+m</code> for order n, petal m). <b>SN3D</b> (a normalisation) says
            each pattern peaks at exactly 1. Together they're <b>AmbiX</b>: what Leitner, openfield, Neurogrande and the
            IEM plug-ins speak.</p>`,
          task: `Write <code>encode(az, el)</code>, giving back <code>[W, Y, Z, X]</code>. Drag the dot round you and watch the four chips.`,
          code: RAD + `
// az, el in radians. Give back the four channels in ACN order: [W, Y, Z, X]
function encode(az, el) {
  return [1, 0, 0, 0]
}

print(encode(rad(90), 0))      // at your left ear: want [1, 1, 0, 0]
`,
          check: r => attempt(r, () => {
            for (const [a, e] of [[90, 0], [0, 0], [-135, 0], [30, 45], [200, -20]]) {
              const v = list(get(r, 'encode', rad(a), rad(e)), 'encode', 4), want = S.encode(rad(a), rad(e));
              if (!close(v, want, 1e-6)) return `encode(rad(${a}), rad(${e})) gave ${show(v)}; I want ${show(want)} (order W, Y, Z, X).`;
            }
            return true;
          }),
          hints: ['<code>return [1, Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]</code>'],
          solution: RAD + ENCODE + `\nprint(encode(rad(90), 0))\n`,
        },
        {
          view: { sources: 1, arc: true }, probe: ambiProbe,
          say: `<p>Here's the magic. To turn the <i>whole scene</i> (a hundred sources, or a recording) round you, you don't
            touch the sources: you mix X and Y, exactly like turning a point drawn on paper. W and Z don't change
            (the ball and the up-down pattern look the same after a turn about the vertical).</p>
            <pre>X' = X cos(yaw) - Y sin(yaw)
Y' = X sin(yaw) + Y cos(yaw)</pre>
            <p>A positive <code>yaw</code> turns everything to the left. This is how head tracking works, and how
            Neurogrande's weather turns its scene toward the wind.</p>
            <p><code>let [w, y, z, x] = b</code> unpacks a list of four into four names at once.</p>`,
          task: `Write <code>rotate(b, yaw)</code>. Encoding at 30° then turning 20° should equal encoding at 50°.`,
          code: RAD + ENCODE + `
// b: [W, Y, Z, X]. Turn the scene by yaw (radians, + is to the left)
function rotate(b, yaw) {
  let [w, y, z, x] = b
  return [w, y, z, x]
}

print(rotate(encode(rad(30), 0), rad(20)), encode(rad(50), 0))
`,
          check: r => attempt(r, () => {
            const a = list(get(r, 'rotate', S.encode(rad(30), 0), rad(20)), 'rotate', 4), want = S.encode(rad(50), 0);
            if (!close(a, want, 1e-6)) return `rotate(encode(30°), 20°) gave ${show(a)}; encode(50°) is ${show(want)}.`;
            const b = [0.3, -0.2, 0.5, 0.7], v = list(get(r, 'rotate', b, rad(-75)), 'rotate', 4), w = S.rotate(b, rad(-75));
            if (!close(v, w, 1e-6)) return `Turning [0.3, -0.2, 0.5, 0.7] by -75° gave ${show(v)}; I want ${show(w)}. W and Z stay as they are.`;
            return true;
          }),
          hints: ['<code>return [w, x * Math.sin(yaw) + y * Math.cos(yaw), z, x * Math.cos(yaw) - y * Math.sin(yaw)]</code>'],
          solution: RAD + ENCODE + ROTATE + `\nprint(rotate(encode(rad(30), 0), rad(20)), encode(rad(50), 0))\n`,
        },
        {
          view: { sources: 1, speakers: SQUARE, arc: true }, gains: (r, sc) => list(get(r, 'decode', S.encode(azOf(sc), 0), SQUARE), 'decode', 4),
          probe: (r, sc) => { const g = list(get(r, 'decode', S.encode(azOf(sc), 0), SQUARE), 'decode', 4); return [...['front left', 'back left', 'back right', 'front right'].map((n, i) => [n, f3(g[i]), g[i]]), ['all together', f3(g.reduce((a, b) => a + b, 0))]]; },
          say: `<p>To <b>decode</b> for a ring of <code>N</code> loudspeakers, ask each speaker: how much of the field points my
            way? A speaker at azimuth <code>φ</code> (phi) gets</p>
            <pre>gain = (W + 2 (X cos φ + Y sin φ)) / N</pre>
            <p>For a flat ring we can leave Z out. Here's a square: speakers at 45°, 135°, -135°, -45°. They're drawn round
            you; their size is their gain.</p>
            <p><b>▶ real HRTF</b> now plays through <i>virtual speakers</i>: each speaker is a point heard through the measured
            head, at your gains. That's exactly how a binaural ambisonics decoder works.</p>`,
          task: `Write <code>decode(b, speakers)</code>: a list of gains, one per speaker. <code>.map</code> makes a new list by calling a function on every item.`,
          code: RAD + ENCODE + `
let square = [rad(45), rad(135), rad(-135), rad(-45)]

// b: [W, Y, Z, X]. speakers: their azimuths. One gain per speaker.
function decode(b, speakers) {
  let [w, y, z, x] = b
  let N = speakers.length
  return speakers.map(phi => 0)
}

print(decode(encode(rad(45), 0), square))     // want [0.75, 0.25, -0.25, 0.25]
`,
          check: r => attempt(r, () => {
            for (const a of [45, 0, 100, -160]) {
              const v = list(get(r, 'decode', S.encode(rad(a), 0), SQUARE), 'decode', 4), want = S.decode(S.encode(rad(a), 0), SQUARE);
              if (!close(v, want, 1e-6)) return `For a sound at ${a}° I got ${show(v)}; I want ${show(want)}.`;
            }
            const v = list(get(r, 'decode', S.encode(rad(20), 0), EIGHT), 'decode', 8), want = S.decode(S.encode(rad(20), 0), EIGHT);
            return close(v, want, 1e-6) ? true : 'It works for four speakers but not for eight: divide by speakers.length, not by 4.';
          }),
          hints: ['<code>return speakers.map(phi => (w + 2 * (x * Math.cos(phi) + y * Math.sin(phi))) / N)</code>'],
          solution: RAD + ENCODE + `\nlet square = [rad(45), rad(135), rad(-135), rad(-45)]\n\nfunction decode(b, speakers) {\n  let [w, y, z, x] = b\n  let N = speakers.length\n  return speakers.map(phi => (w + 2 * (x * Math.cos(phi) + y * Math.sin(phi))) / N)\n}\n\nprint(decode(encode(rad(45), 0), square))\n`,
        },
        {
          view: { sources: 1, speakers: SQUARE, arc: true }, gains: (r, sc) => list(get(r, 'decode', S.encode(azOf(sc), 0), SQUARE), 'decode', 4),
          code: RAD + ENCODE + `\nfunction decode(b, speakers) {\n  let [w, y, z, x] = b\n  let N = speakers.length\n  return speakers.map(phi => (w + 2 * (x * Math.cos(phi) + y * Math.sin(phi))) / N)\n}\n`,
          say: `<p>Put the sound on the front-left speaker. That speaker gets 0.75, its two neighbours 0.25, and the one
            behind you on the right gets <b>-0.25</b>: drawn red.</p>`,
          quiz: { q: 'What does a negative speaker gain do?',
            options: ['nothing: it\'s silent', 'it plays the sound upside down (pushing when the others pull), to cancel the field where it shouldn\'t be', 'it plays it quieter'],
            answer: 1,
            why: 'The gains add up to 1 at the middle of the ring, and the backward speaker cancels sound from the wrong side. At the exact centre it\'s perfect; a little off-centre it sounds phasey. That\'s why real decoders soften it with <b>max-rE weights</b> (Zotter & Frank): Neurogrande decodes with them.',
            wrong: { 0: 'Not silent: the red square is a real signal.', 2: 'Quieter would be a small positive gain.' } },
        },
        {
          view: { sources: 1, speakers: EIGHT, arc: true }, gains: (r, sc) => list(get(r, 'decodeOrder', azOf(sc), 3, EIGHT), 'decodeOrder', 8),
          probe: (r, sc) => { const out = []; for (const M of [1, 2, 3]) { const g = list(get(r, 'decodeOrder', azOf(sc), M, EIGHT), 'decodeOrder', 8); out.push([`order ${M}: loudest speaker`, f3(Math.max(...g)), Math.max(...g)]); } return out; },
          say: `<p>First order is blurry: a sound spreads over half the ring. <b>Higher orders</b> add more patterns with more
            petals, so a sound can be pinned to a narrower spot. In a flat ring, order <code>m</code> adds
            <code>cos(m·az)</code> and <code>sin(m·az)</code>, and the decoder for a sound straight from its azimuth becomes</p>
            <pre>gain = (1 + 2 cos(az - φ) + 2 cos(2(az - φ)) + … up to order M) / N</pre>
            <p>In full 3-D, order <code>N</code> needs <code>(N + 1)²</code> channels: 4 at first order, 16 at third, 64 at
            seventh. That's Leitner's table (3rd to 7th order), openfield's (up to 64 channels), and why Neurogrande keeps
            reflections at a lower order than the direct sound: fewer channels, less work.</p>`,
          task: `Write <code>decodeOrder(az, M, speakers)</code> with a loop over the orders 1 to <code>M</code>. Eight speakers are drawn at order 3: drag the source and see how narrow it gets.`,
          code: RAD + `
let eight = [0, 45, 90, 135, 180, -135, -90, -45].map(rad)

function decodeOrder(az, M, speakers) {
  let N = speakers.length
  return speakers.map(phi => {
    let sum = 1
    // add 2 * cos(m * (az - phi)) for every order m from 1 to M
    return sum / N
  })
}

print(decodeOrder(0, 1, eight))
print(decodeOrder(0, 3, eight))
`,
          check: r => attempt(r, () => {
            for (const [a, M] of [[0, 1], [0, 3], [rad(30), 2], [rad(-100), 3]]) {
              const v = list(get(r, 'decodeOrder', a, M, EIGHT), 'decodeOrder', 8), want = S.decodeOrder(a, M, EIGHT);
              if (!close(v, want, 1e-6)) return `decodeOrder(${f2(a)}, ${M}, eight) gave ${show(v)}; I want ${show(want)}.`;
            }
            return true;
          }),
          hints: ['<code>for (let m = 1; m &lt;= M; m++) sum += 2 * Math.cos(m * (az - phi))</code>'],
          solution: RAD + `\nlet eight = [0, 45, 90, 135, 180, -135, -90, -45].map(rad)\n\nfunction decodeOrder(az, M, speakers) {\n  let N = speakers.length\n  return speakers.map(phi => {\n    let sum = 1\n    for (let m = 1; m <= M; m++) sum += 2 * Math.cos(m * (az - phi))\n    return sum / N\n  })\n}\n\nprint(decodeOrder(0, 1, eight))\nprint(decodeOrder(0, 3, eight))\n`,
        },
        {
          view: { sources: 1, speakers: EIGHT },
          say: `<p>One last count before we leave the sphere.</p>`,
          quiz: { q: 'How many channels does 5th-order (full 3-D) ambisonics need?', options: ['6', '11', '25', '36'], answer: 3,
            why: '(5 + 1)² = 36: openfield\'s and Leitner\'s 5th-order setting. Channels grow as the square of the order; sharpness grows only with the order.',
            wrong: { 0: 'That\'s order + 1: count the petals of every order up to 5, not just the orders.', 1: '2 × 5 + 1 = 11 is the flat ring (circular harmonics); the sphere needs more.', 2: '25 is 4th order: (4 + 1)².' } },
        },
      ],
      outro: `Encode, turn, decode: the whole of ambisonics in three functions. AmbiX files from Leitner or openfield are your W Y Z X, plus more petals.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'distance', title: 'far away', minutes: 14, bench: 'room',
      chapter: 'a room around them', chapterNote: 'distance, echoes, tails and movement',
      blurb: 'the inverse distance law, air absorption, Doppler',
      steps: [
        {
          view: { sources: 1 },
          say: `<p>Far sounds are quieter, duller, later, and (the next lessons) wetter: more room, less of the sound itself.</p>
            <p><b>Quieter</b>: a sound spreads over a sphere that grows as it travels, so its pressure falls as one over the
            distance. Twice as far, half the gain: -6 dB. Close in, that would shoot up to infinity, so everyone stops it at
            some distance: Neurogrande uses 1 metre.</p>
            <p><b>Duller</b>: air soaks up high frequencies, more every metre.</p>
            <p><b>Later</b>: 343 metres a second means about 3 ms a metre. Change the distance quickly and the pitch bends:
            the <b>Doppler</b> effect.</p>`,
        },
        {
          view: { sources: 1 },
          probe: (r, sc) => { const d = S.dist(sc.sources[0], sc.listener), g = num(get(r, 'gain', d), 'gain'); return [['distance', f2(d) + ' m'], ['gain', f3(g) + ' · ' + dB(g), g]]; },
          render: (r, sc) => { const d = S.dist(sc.sources[0], sc.listener); return panned(BURSTS, S.panPower(S.panFromAz(azOf(sc))).map(v => v * num(get(r, 'gain', d), 'gain'))); },
          say: `<p>One over the distance, never more than 1 (closer than a metre stays at 1). <code>Math.max(1, r)</code>
            gives whichever of the two is bigger.</p>`,
          task: `Write <code>gain(r)</code>. Drag the dot near and far and listen.`,
          code: `// r: the distance in metres. Give back the gain.
function gain(r) {
  return 1
}

print(gain(0.5), gain(1), gain(2), gain(4))     // want 1 1 0.5 0.25
`,
          check: r => attempt(r, () => {
            for (const d of [0.3, 1, 2, 4, 10]) { const v = num(get(r, 'gain', d), `gain(${d})`); if (Math.abs(v - S.distGain(d)) > 1e-6) return `gain(${d}) gave ${f3(v)}; I want ${f3(S.distGain(d))}.`; }
            return true;
          }),
          hints: ['<code>return 1 / Math.max(1, r)</code>'],
          solution: `function gain(r) {\n  return 1 / Math.max(1, r)\n}\n\nprint(gain(0.5), gain(1), gain(2), gain(4))\n`,
        },
        {
          view: { sources: 1 },
          probe: (r, sc) => { const d = S.dist(sc.sources[0], sc.listener); return [['distance', f2(d) + ' m'], ['air lets through up to', Math.round(num(get(r, 'air', d), 'air')) + ' Hz', num(get(r, 'air', d), 'air') / 20000]]; },
          render: (r, sc) => { const d = S.dist(sc.sources[0], sc.listener); const x = list(get(r, 'onepole', Array.from(BURSTS), num(get(r, 'air', d), 'air')), 'onepole'); return panned(Float32Array.from(x), S.panPower(S.panFromAz(azOf(sc))).map(v => v / Math.max(1, d))); },
          say: `<p>The air in Neurogrande is a <b>one-pole lowpass</b> filter whose <b>cutoff</b> (the frequency where it starts
            to cut) falls with distance:</p>
            <pre>cutoff = 20000 / (1 + 0.6 r)        kept between 1500 and 20000 Hz</pre>
            <p>A one-pole filter is the gentlest there is: each sample, the output <code>y</code> moves part of the way toward
            the input, like a CSS transition easing toward its target. How big a part, <code>k</code>, comes from the cutoff.
            Small k: slow, smooth, dull.</p>
            <pre>k = 1 - e^(-2π cutoff / SR)
y = y + k (x - y)</pre>`,
          task: `Write <code>air(r)</code> and finish <code>onepole(x, fc)</code>. <b>▶ your maths</b> uses both (and the 1/r gain).`,
          code: `function air(r) {
  return 20000      // the cutoff in Hz for a source r metres away
}

function onepole(x, fc) {
  let k = 1 - Math.exp(-2 * Math.PI * fc / SR)
  let y = 0
  let out = []
  for (let i = 0; i < x.length; i++) {
    // move y part of the way (k) toward x[i], then out.push(y)
  }
  return out
}

print(air(1), air(10), air(50))
print(onepole([1, 1, 1, 1], 1000))
`,
          check: r => attempt(r, () => {
            for (const d of [0, 1, 10, 30]) { const v = num(get(r, 'air', d), `air(${d})`); if (Math.abs(v - S.airCut(d)) > 0.01) return `air(${d}) gave ${f2(v)}; I want ${f2(S.airCut(d))}. (Keep it between 1500 and 20000 with Math.max and Math.min.)`; }
            const x = [1, 1, 1, 1, 0, 0, -0.5, 0.25], v = list(get(r, 'onepole', x, 2000), 'onepole', x.length), want = Array.from(S.onepole(x, 2000));
            return close(v, want, 1e-5) ? true : `onepole([1, 1, 1, 1, 0, 0, -0.5, 0.25], 2000) gave ${show(v)}; I want ${show(want)}.`;
          }),
          hints: ['<code>return Math.min(20000, Math.max(1500, 20000 / (1 + 0.6 * r)))</code>', 'In the loop: <code>y += k * (x[i] - y)</code> then <code>out.push(y)</code>.'],
          solution: `function air(r) {\n  return Math.min(20000, Math.max(1500, 20000 / (1 + 0.6 * r)))\n}\n\nfunction onepole(x, fc) {\n  let k = 1 - Math.exp(-2 * Math.PI * fc / SR)\n  let y = 0\n  let out = []\n  for (let i = 0; i < x.length; i++) {\n    y += k * (x[i] - y)\n    out.push(y)\n  }\n  return out\n}\n\nprint(air(1), air(10), air(50))\nprint(onepole([1, 1, 1, 1], 1000))\n`,
        },
        {
          view: { sources: 1 },
          say: `<p>A source moving away at <code>v</code> metres a second stretches its waves out: every wave starts a little further
            away than the last. The pitch is multiplied by</p>
            <pre>ratio = c / (c + v)          c = 343; v > 0 going away, v &lt; 0 coming closer</pre>
            <p>This is the "radial" speed: only the part of the motion straight toward or away from you counts. A sound
            circling you at a steady distance doesn't bend at all.</p>`,
          task: `Write <code>doppler(v)</code>. Coming at you at 34.3 m/s (about 123 km/h), the pitch goes up by about 11%.`,
          code: `function doppler(v) {
  return 1
}

print(doppler(-34.3), doppler(0), doppler(34.3))
`,
          check: r => attempt(r, () => {
            for (const v of [-34.3, 0, 20, 100]) { const g = num(get(r, 'doppler', v), `doppler(${v})`); if (Math.abs(g - S.doppler(v)) > 1e-6) return `doppler(${v}) gave ${f3(g)}; I want ${f3(S.doppler(v))}.`; }
            return true;
          }),
          hints: ['<code>return 343 / (343 + v)</code>'],
          solution: `function doppler(v) {\n  return 343 / (343 + v)\n}\n\nprint(doppler(-34.3), doppler(0), doppler(34.3))\n`,
        },
        {
          view: { sources: 1 },
          render: r => {
            const n = Math.round(3.5 * SR), L = new Float32Array(n), R = new Float32Array(n);
            let ph = 0, y = 0;
            for (let i = 0; i < n; i++) {
              const t = i / SR - 1.75, x = 20 * t, d = Math.hypot(x, 3), v = num(get(r, 'radial', t, 20, 3), 'radial');
              ph += 330 * num(r.fns.doppler(v), 'doppler') / SR;
              const k = 1 - Math.exp(-2 * Math.PI * S.airCut(d) / SR);
              y += k * ((ph % 1) * 2 - 1 - y);
              const g = 0.5 / Math.max(1, d), [gl, gr] = S.panPower(Math.max(-1, Math.min(1, x / d)));
              L[i] = y * g * gl; R[i] = y * g * gr;
            }
            return { L, R };
          },
          say: `<p>A car drives past along a straight road, <code>miss</code> metres from you at its closest, at <code>speed</code>
            metres a second. Say it passes you at time 0: then it's <code>x = speed * t</code> along the road, and its
            distance is <code>r = √(x² + miss²)</code> (Pythagoras again: <code>Math.hypot(x, miss)</code>).</p>
            <p>How fast is that distance changing? That's the radial speed:</p>
            <pre>v = speed × x / r</pre>
            <p>Negative before it passes (coming closer), zero right beside you, positive after.</p>`,
          task: `Write <code>radial(t, speed, miss)</code>. Then <b>▶ your maths</b> is a saw-wave car going past, left to right, with your Doppler.`,
          code: `function doppler(v) {
  return 343 / (343 + v)
}

// the radial speed of a car passing at time 0
function radial(t, speed, miss) {
  let x = speed * t
  let r = Math.hypot(x, miss)
  return 0
}

print(radial(-1, 20, 3), radial(0, 20, 3), radial(1, 20, 3))
`,
          check: r => attempt(r, () => {
            for (const t of [-2, -0.1, 0, 0.3, 2]) {
              const v = num(get(r, 'radial', t, 20, 3), 'radial'), want = 20 * 20 * t / Math.hypot(20 * t, 3);
              if (Math.abs(v - want) > 1e-6) return `radial(${t}, 20, 3) gave ${f3(v)}; I want ${f3(want)}.`;
            }
            return typeof r.fns.doppler === 'function' ? true : 'Keep doppler(v) in your code: the car needs it.';
          }),
          hints: ['<code>return speed * x / r</code>'],
          solution: `function doppler(v) {\n  return 343 / (343 + v)\n}\n\nfunction radial(t, speed, miss) {\n  let x = speed * t\n  let r = Math.hypot(x, miss)\n  return speed * x / r\n}\n\nprint(radial(-1, 20, 3), radial(0, 20, 3), radial(1, 20, 3))\n`,
        },
        {
          view: { sources: 1 },
          say: `<p>There's another way to get Doppler, and it's how real spatial engines do it: put every source through a
            <b>delay line</b> as long as its travel time (<code>r / 343</code> seconds). Move the source and the delay changes;
            reading a changing delay stretches or squeezes the sound by itself. No ratio needed. Neurogrande's reflections are
            read from such a delay line, each at its own path length.</p>`,
          quiz: { q: 'A source\'s delay shrinks by 1 ms every second. What do you hear?', options: ['it gets quieter', 'the pitch goes up by about 0.1%', 'the pitch goes down by 1%', 'nothing'], answer: 1,
            why: 'Shrinking by 1 ms a second, the delay line hands you 1.001 seconds of sound every second: the pitch rises by a ratio of about 1.001. (That delay change is a source coming at you at 0.343 m/s.)',
            wrong: { 0: 'The delay alone doesn\'t change the level.', 2: 'Shrinking delay means coming closer: up, not down. And 1 ms a second is 0.1%.', 3: 'It\'s small, but a 0.1% bend is there.' } },
        },
      ],
      outro: `1/r, a one-pole of air, and Doppler: three lines each, and a sound has a distance.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'echoes', title: 'the first bounces: image sources', minutes: 15, bench: 'room',
      blurb: 'mirror rooms, echo delays and gains, an early impulse response',
      steps: [
        {
          view: { sources: 1, images: true },
          say: `<p>Clap in a room. First the sound comes straight to you, then from each wall, the floor and the ceiling, then
            from bounces of bounces. The first few are the <b>early reflections</b>: they tell your ear the room's size and
            where you stand in it.</p>
            <p>A neat trick finds them (Allen and Berkley, 1979: the <b>image-source method</b>). A wall is a mirror. The echo off
            a wall sounds exactly like a twin of the source standing behind the wall, at the mirror-image spot, heard through
            the wall as if it were glass. The dashed rooms on the right are those mirror rooms.</p>
            <p>The room has walls at <code>x = 0</code> and <code>x = room.x</code>, <code>y = 0</code> and <code>y = room.y</code>,
            floor <code>z = 0</code> and ceiling <code>z = room.z</code>.</p>`,
        },
        {
          view: { sources: 1, images: true }, points: (r, sc) => get(r, 'images', sc.sources[0], sc.room),
          say: `<p>Mirroring a point in the wall at 0 flips its sign: <code>x</code> becomes <code>-x</code>. Mirroring in the wall
            at <code>room.x</code> puts it as far beyond that wall as it was in front: <code>2 * room.x - x</code>. The other
            two coordinates stay. Same for y (side walls) and z (floor and ceiling).</p>
            <p>A point is written <code>{ x: 1, y: 2, z: 3 }</code>: an <b>object</b>, a bundle of named numbers (like a CSS rule's
            properties). <code>s.x</code> reads one.</p>`,
          task: `Finish <code>images(s, room)</code>: six image sources, one per wall. They appear as yellow dots, with their paths to you.`,
          code: `function images(s, room) {
  return [
    { x: -s.x, y: s.y, z: s.z },              // the back wall (x = 0)
    { x: 2 * room.x - s.x, y: s.y, z: s.z },  // the front wall (x = room.x)
    // the two side walls, the floor, the ceiling
  ]
}

print(images(scene.sources[0], scene.room))
`,
          check: r => attempt(r, () => {
            const src = { x: 2, y: 1.5, z: 1.2 }, room = { x: 8, y: 6, z: 3 };
            const v = get(r, 'images', src, room);
            return samePoints(v, S.images1(src, room), 'images') ? true : 'Some image is in the wrong place. Side walls change y (-y and 2 * room.y - y), floor and ceiling change z.';
          }),
          hints: ['<code>{ x: s.x, y: -s.y, z: s.z }, { x: s.x, y: 2 * room.y - s.y, z: s.z },</code>', '<code>{ x: s.x, y: s.y, z: -s.z }, { x: s.x, y: s.y, z: 2 * room.z - s.z },</code>'],
          solution: IMAGES + `\nprint(images(scene.sources[0], scene.room))\n`,
        },
        {
          view: { sources: 1, images: true }, points: (r, sc) => get(r, 'images', sc.sources[0], sc.room),
          probe: (r, sc) => get(r, 'echoes', sc.sources[0], sc.listener, sc.room, 0.8).slice(0, 7).map((e, i) => [i ? `echo ${i}` : 'direct', (e.delay * 1000).toFixed(1) + ' ms · ' + f3(e.gain), e.gain]),
          say: `<p>Each image (and the source itself) arrives after its distance divided by 343, and as loud as one over its distance,
            times how much the wall gives back: <code>beta</code>, the <b>reflection coefficient</b> (1 a perfect mirror, 0 a
            perfect sponge). The direct sound doesn't touch a wall, so no beta.</p>
            <p><code>out.sort((p, q) => p.delay - q.delay)</code> puts the list in time order: sort asks your little function
            which of two comes first.</p>`,
          task: `Write <code>echoes(src, lis, room, beta)</code>: the direct sound and six echoes, <code>{ delay, gain }</code> each, earliest first.`,
          code: DIST + IMAGES + `
function echoes(src, lis, room, beta) {
  let d = dist(src, lis)
  let out = [{ delay: d / 343, gain: 1 / Math.max(1, d) }]     // the direct sound
  // one more { delay, gain } for every image p: its distance to lis, gain beta / Math.max(1, distance)
  return out.sort((p, q) => p.delay - q.delay)
}

print(echoes(scene.sources[0], scene.listener, scene.room, 0.8))
`,
          check: r => attempt(r, () => {
            const src = { x: 6, y: 4.2, z: 1.6 }, lis = { x: 3.5, y: 3, z: 1.6 }, room = { x: 8, y: 6, z: 3 };
            const v = get(r, 'echoes', src, lis, room, 0.7), want = S.echoes(src, lis, room, 0.7);
            if (!Array.isArray(v) || v.length !== 7) return `I want seven: the direct sound and six echoes. I got ${Array.isArray(v) ? v.length : show(v)}.`;
            for (let i = 0; i < 7; i++) {
              if (!(Math.abs(v[i].delay - want[i].delay) < 1e-6)) return `Echo ${i} arrives at ${f3(v[i].delay * 1000)} ms; I expected ${f3(want[i].delay * 1000)} ms. Are they sorted, and is each delay its distance / 343?`;
              if (!(Math.abs(v[i].gain - want[i].gain) < 1e-6)) return `Echo ${i} has gain ${f3(v[i].gain)}; I expected ${f3(want[i].gain)} (beta / Math.max(1, distance)).`;
            }
            return true;
          }),
          hints: ['<code>for (let p of images(src, room)) {</code> … <code>}</code>', 'Inside: <code>let e = dist(p, lis)</code> and <code>out.push({ delay: e / 343, gain: beta / Math.max(1, e) })</code>'],
          solution: DIST + IMAGES + ECHOES + `\nprint(echoes(scene.sources[0], scene.listener, scene.room, 0.8))\n`,
        },
        {
          bench: 'ir',
          say: `<p>Now draw them as an <b>impulse response</b>: a list of samples, silent except for a spike at each echo's time,
            as tall as its gain. <code>new Float32Array(n)</code> is a list of n zeros made for sound (32-bit numbers).</p>
            <p>The bench draws it, its energy decay in dB, and can play a clap in it. It sounds like a small, hard, odd room:
            seven spikes aren't a room yet.</p>`,
          task: `Write <code>earlyIR(src, lis, room, beta)</code>: 0.1 s of samples with every echo's gain at <code>Math.round(delay * SR)</code>.`,
          code: DIST + IMAGES + ECHOES + `
function earlyIR(src, lis, room, beta) {
  let h = new Float32Array(Math.round(0.1 * SR))
  // for every echo e: add e.gain at the sample Math.round(e.delay * SR)
  return h
}

let room = { x: 8, y: 6, z: 3 }
ir(earlyIR({ x: 6, y: 4.2, z: 1.6 }, { x: 3.5, y: 3, z: 1.6 }, room, 0.8), 'seven spikes')
`,
          check: r => attempt(r, () => {
            const src = { x: 5, y: 2, z: 1 }, lis = { x: 2, y: 4, z: 1.5 }, room = { x: 7, y: 5, z: 2.8 };
            const v = get(r, 'earlyIR', src, lis, room, 0.6), want = S.echoIR(S.echoes(src, lis, room, 0.6), 0.1);
            const got = list(v, 'earlyIR', want.length);
            return close(got, Array.from(want), 1e-5) ? true : 'Not quite: every echo should land at Math.round(e.delay * SR), adding (+=) its gain there.';
          }),
          hints: ['<code>for (let e of echoes(src, lis, room, beta)) h[Math.round(e.delay * SR)] += e.gain</code>'],
          solution: DIST + IMAGES + ECHOES + `\nfunction earlyIR(src, lis, room, beta) {\n  let h = new Float32Array(Math.round(0.1 * SR))\n  for (let e of echoes(src, lis, room, beta)) h[Math.round(e.delay * SR)] += e.gain\n  return h\n}\n\nlet room = { x: 8, y: 6, z: 3 }\nir(earlyIR({ x: 6, y: 4.2, z: 1.6 }, { x: 3.5, y: 3, z: 1.6 }, room, 0.8), 'seven spikes')\n`,
        },
        {
          bench: 'ir',
          say: `<p>Each echo has its own image, so each can come from its own direction: Neurogrande encodes the six first-order
            images of a 9 × 7 × 3.5 m shoebox into ambisonics, each delayed by its path and quieter by its distance, exactly
            your <code>echoes</code>.</p>
            <p>Going further means images of images: order 2 has 18 more, order 3 another 38, and it keeps growing.</p>`,
          quiz: { q: 'Why not simply compute image sources up to order 50 for the whole reverb?',
            options: ['image sources only work for one wall', 'the number of images explodes (thousands, then millions), and the late tail is so dense it can be faked far more cheaply', 'the delays would be negative'],
            answer: 1,
            why: 'After a few bounces the echoes come so thick and fast that the ear only hears their overall decay, not each one. That decay is what the next lesson builds from four delay lines.',
            wrong: { 0: 'Mirror the mirrors: it works for all six walls and every bounce.', 2: 'Further images are further away: always later.' } },
        },
      ],
      outro: `Mirror rooms: every early echo is a twin of the source behind a wall. Now the part that's too dense to count.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'tail', title: 'the tail: a feedback delay network', minutes: 20, bench: 'ir',
      blurb: 'RT60 and Sabine, Jot\'s gains, an FDN in JavaScript, then the same in C',
      steps: [
        {
          say: `<p>The late part of a reverb is its <b>tail</b>: echoes so thick they blur into a smooth hiss that dies away. One
            number says most about it: <b>RT60</b>, the time it takes to fall by 60 dB (to a millionth of its energy).
            A bathroom has maybe 1.5 s, a living room 0.4 s, a cathedral 6.</p>
            <p>Wallace Sabine found the rule in 1898, timing organ pipes in a lecture hall with a stopwatch and his ears:</p>
            <pre>RT60 = 0.161 × V / (S × α)</pre>
            <p><code>V</code> is the room's volume (m³), <code>S</code> the area of all its surfaces (m²), and <code>α</code>
            (alpha) the <b>absorption</b>: how much of the sound a surface swallows each bounce (0 a mirror, 1 an open window).
            Bigger rooms ring longer; softer ones shorter.</p>`,
          task: `Write <code>sabine(lx, ly, lz, alpha)</code> for a shoebox room. The 8 × 6 × 3 m room with alpha 0.2 should ring about 0.64 s.`,
          code: `function sabine(lx, ly, lz, alpha) {
  let V = lx * ly * lz
  let S = 0         // six walls: two of each pair (floor and ceiling, front and back, the sides)
  return 0.161 * V / (S * alpha)
}

print(sabine(8, 6, 3, 0.2), 'seconds')
`,
          check: r => attempt(r, () => {
            for (const [a, b, c, al] of [[8, 6, 3, 0.2], [20, 15, 8, 0.1], [3, 2.5, 2.4, 0.5]]) {
              const v = num(get(r, 'sabine', a, b, c, al), 'sabine'), want = S.sabine(a, b, c, al);
              if (Math.abs(v - want) > 1e-3) return `sabine(${a}, ${b}, ${c}, ${al}) gave ${f3(v)}; I want ${f3(want)}. S = 2 * (lx * ly + lx * lz + ly * lz).`;
            }
            return true;
          }),
          hints: ['<code>let S = 2 * (lx * ly + lx * lz + ly * lz)</code>'],
          solution: `function sabine(lx, ly, lz, alpha) {\n  let V = lx * ly * lz\n  let S = 2 * (lx * ly + lx * lz + ly * lz)\n  return 0.161 * V / (S * alpha)\n}\n\nprint(sabine(8, 6, 3, 0.2), 'seconds')\n`,
        },
        {
          say: `<p>A <b>feedback delay network</b> (FDN) fakes the tail with a few delay lines whose outputs are mixed and fed back
            into each other. Each trip round a line, the sound is turned down a little, so it dies away.</p>
            <p>How much is "a little"? Jean-Marc Jot's answer: a line <code>len</code> samples long is gone round
            <code>rt60 × SR / len</code> times in <code>rt60</code> seconds, and after all those trips it must be down 60 dB, a
            gain of <code>10^-3</code> (0.001). So each trip multiplies by</p>
            <pre>g = 10^(-3 × len / (rt60 × SR))</pre>
            <p>Every line then decays at the same rate, whatever its length. <code>Math.pow(10, x)</code> is 10 to the power x.
            Neurogrande's <code>rt60</code> setting computes exactly this for its eight lines.</p>`,
          task: `Write <code>jot(len, rt60)</code>.`,
          code: `function jot(len, rt60) {
  return 1
}

print(jot(1031, 1.2), jot(1871, 1.2), jot(1031, 0.3))
`,
          check: r => attempt(r, () => {
            for (const [l, t] of [[1031, 1.2], [1871, 1.2], [1031, 0.3], [4800, 2]]) { const v = num(get(r, 'jot', l, t), 'jot'); if (Math.abs(v - S.jot(l, t)) > 1e-6) return `jot(${l}, ${t}) gave ${f3(v)}; I want ${S.jot(l, t).toFixed(4)}.`; }
            return true;
          }),
          hints: ['<code>return Math.pow(10, -3 * len / (rt60 * SR))</code>'],
          solution: JOT + `\nprint(jot(1031, 1.2), jot(1871, 1.2), jot(1031, 0.3))\n`,
        },
        {
          say: `<p>Here's a whole FDN with four lines, nearly finished. The pieces:</p>
            <p><b>Delay lines</b> are lists used as a ring: read at <code>at[k]</code>, write the new value at the same place, step
            on, wrap round at the end (<code>%</code> is the remainder: it brings the index back to 0).</p>
            <p>The <b>mixer</b> is a <b>Hadamard matrix</b>: every output goes into every line, with + and - signs arranged so the
            mix neither makes nor loses energy (an <i>orthogonal</i> matrix). That spreads each echo into all the lines and
            makes the echoes multiply.</p>
            <p>The lengths share no factors, so the echoes never line up into a buzz.</p>`,
          task: `Fill in the one missing line: what each line gets written is its mix <code>m[k]</code> times its Jot gain <code>g[k]</code>, plus the <code>input</code>. Aim: an RT60 of 1.2 s (the readout measures it).`,
          code: JOT + FDN_TOP + `      lines[k][at[k]] = input                      // ← your turn\n` + FDN_BOTTOM + `\nir(fdn(1.2, 2.5), 'my FDN')\n`,
          check: r => attempt(r, () => {
            const a = Float32Array.from(list(get(r, 'fdn', 1.2, 2.5), 'fdn'));
            let peak = 0; for (const v of a) peak = Math.max(peak, Math.abs(v));
            if (peak > 4) return 'It grows instead of dying away: the gain must multiply what comes back (m[k] * g[k]).';
            const t = S.rt60(a);
            if (!t) return 'It doesn\'t decay yet (no tail to measure): write m[k] * g[k] + input into each line.';
            if (Math.abs(t - 1.2) > 0.12) return `It rings ${f2(t)} s; I want 1.2 s. Use g[k] for line k.`;
            const b = S.rt60(Float32Array.from(list(get(r, 'fdn', 0.5, 1.5), 'fdn')));
            return Math.abs(b - 0.5) < 0.06 ? true : `fdn(0.5, ...) rings ${f2(b)} s instead of 0.5.`;
          }),
          hints: ['<code>lines[k][at[k]] = m[k] * g[k] + input</code>'],
          solution: JOT + FDN + `\nir(fdn(1.2, 2.5), 'my FDN')\n`,
        },
        {
          bench: 'cfdn', lang: 'c', mode: 'main',
          say: `<p>Real reverbs run this loop 48000 times a second for every channel, with no time to spare: so they're written in
            <b>C</b>, the language of plug-ins and firmware (the <i>iron</i> module teaches it from the start). Same maths,
            stricter spelling: every name has a <b>type</b> (<code>int</code> a whole number, <code>float</code> a number with
            a point), every line ends with <code>;</code>, and <code>1.5f</code> means "1.5 as a float".</p>
            <p><code>powf</code> is C's <code>Math.pow</code> for floats. <code>printf</code> prints; <code>%.4f</code> inside it means
            "a float here, 4 decimals".</p>`,
          task: `Make <code>g</code> each line's Jot gain for an RT60 of 1.5 s, and run it.`,
          code: C`#include "wirewood.h"

int main(void)
{
    int len[4] = { 1031, 1327, 1523, 1871 };
    float rt60 = 1.5f;
    for (int k = 0; k < 4; k++) {
        float g = 1.0f;          /* your turn: powf(10, ...) */
        printf("line %d: %d samples, gain %.4f\n", k, len[k], g);
    }
    return 0;
}
`,
          check: r => {
            if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
            if (!r.ok) return r.error || 'It didn\'t run to the end.';
            const n = numbers(r.stdout);
            const miss = S.LENS.find(l => !n.some(v => Math.abs(v - S.jot(l, 1.5)) < 0.0006));
            return miss == null ? true : `I don't see the gain for the ${miss}-sample line (${S.jot(miss, 1.5).toFixed(4)}). float g = powf(10.0f, -3.0f * len[k] / (rt60 * SR));`;
          },
          hints: ['<code>float g = powf(10.0f, -3.0f * len[k] / (rt60 * SR));</code>'],
          solution: C`#include "wirewood.h"

int main(void)
{
    int len[4] = { 1031, 1327, 1523, 1871 };
    float rt60 = 1.5f;
    for (int k = 0; k < 4; k++) {
        float g = powf(10.0f, -3.0f * len[k] / (rt60 * SR));
        printf("line %d: %d samples, gain %.4f\n", k, len[k], g);
    }
    return 0;
}
`,
        },
        {
          bench: 'cfdn', lang: 'c', mode: 'audio', seconds: 3,
          say: `<p>Now the whole network in C, as a sound: Wirewood calls your <code>float sound(long n)</code> once for each sample
            <code>n</code> and plays what it gives back. Things that must last from one sample to the next are
            <code>static</code>: made once, kept, like a variable outside a JavaScript function. A list is an <b>array</b>:
            <code>float line[4][2048]</code> is four rows of 2048 floats.</p>
            <p>It's the same as your JavaScript, line for line. The missing line is the same too.</p>`,
          task: `Write the missing line. The readout should say RT60 ≈ 1.5 s; then try <b>▶ plucks in this room</b>.`,
          code: C_FDN_TOP + C`        line[k][at[k]] = in;                       /* your turn */
` + C_FDN_BOTTOM,
          check: r => {
            if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
            if (!r.samples) return r.error || 'No sound came back.';
            const t = S.rt60(r.samples);
            if (!t) return 'There\'s no tail yet: write m[k] * g[k] + in into each line.';
            return Math.abs(t - 1.5) < 0.2 ? true : `It rings ${f2(t)} s; I want about 1.5.`;
          },
          hints: ['<code>line[k][at[k]] = m[k] * g[k] + in;</code>'],
          solution: C_FDN,
        },
        {
          say: `<p>Neurogrande's late field (Spatial.h) is this network grown up:</p>
            <p><b>Eight lines</b>, and instead of Hadamard a <b>Householder</b> mix: each line gets its own output minus a quarter of
            the sum of all eight (<code>o[k] - h</code>). It's orthogonal too, and costs one sum instead of a table.</p>
            <p><b>Damping</b>: a one-pole lowpass inside each line, set so the highs decay at <code>rt60 × hfRatio</code>: real rooms
            and air swallow highs sooner (today's puzzle in C).</p>
            <p><b>Pre-delay</b>: the tail starts a few ms late, after the first reflection, so the early echoes stay clear.</p>
            <p>And each line is <b>encoded from a corner of a cube</b> into ambisonics, so the tail surrounds you from every side.</p>`,
        },
      ],
      outro: `Sabine's rule, Jot's gains and four delay lines: a reverb, in JavaScript and in C.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'measure', title: 'measuring a room', minutes: 16, bench: 'ir',
      blurb: 'Schroeder\'s backward integration, RT60 from a curve, clarity, recreating a room you heard',
      steps: [
        {
          say: `<p>An impulse response is a room's fingerprint. People record one by popping a balloon, firing a starter pistol, or
            playing a slow sine sweep and undoing it. ConvoSolution plays your sounds through such recordings.</p>
            <p>The bench has one ready, called <code>mystery</code>: a room you haven't seen. Show it, and look at the spikes at the
            start (the direct sound and early echoes) and the noisy tail.</p>`,
          task: `Run it.`,
          code: `ir(mystery, 'the mystery room')\nprint(mystery.length, 'samples:', mystery.length / SR, 'seconds')\n`,
          check: r => (r.ok && r.irs && r.irs.length ? true : 'Show it with ir(mystery).'),
          solution: `ir(mystery, 'the mystery room')\nprint(mystery.length, 'samples:', mystery.length / SR, 'seconds')\n`,
        },
        {
          say: `<p>The tail is noisy: square it and it jumps about, so you can't read a slope off it. Manfred Schroeder's 1965 trick:
            for each moment, add up all the energy (the samples squared) <i>still to come</i>, from there to the end. That
            curve is smooth and only ever goes down: the <b>energy decay curve</b>.</p>
            <p>The easy way to compute it is backwards: start at the end with a sum of 0, and walk to the start adding each sample
            squared. Then turn it into dB under the start: <code>10 × log10(e[i] / e[0])</code> (energy uses 10, gains use 20).</p>`,
          task: `Finish the loop in <code>schroeder(h)</code>. The bench's purple curve is the same thing: compare.`,
          code: `function schroeder(h) {
  let e = new Array(h.length).fill(0)
  let sum = 0
  for (let i = h.length - 1; i >= 0; i--) {     // backwards: i-- counts down
    // add h[i] squared to sum, then keep sum in e[i]
  }
  return e.map(v => 10 * Math.log10(v / e[0]))
}

let d = schroeder(mystery)
print('after 0.1 s:', d[4800], 'dB · after 0.5 s:', d[24000], 'dB')
ir(mystery, 'the mystery room')
`,
          check: r => attempt(r, () => {
            const v = get(r, 'schroeder', MYSTERY), want = S.schroeder(MYSTERY);
            if (!v || v.length !== MYSTERY.length) return 'schroeder(h) should give back one number for every sample of h.';
            for (const i of [10, 4800, 24000, 60000]) if (!(Math.abs(v[i] - want[i]) < 0.05)) return `At sample ${i} I get ${f2(want[i])} dB, your curve says ${f2(v[i])}.`;
            return true;
          }),
          hints: ['<code>sum += h[i] * h[i]</code>', '<code>e[i] = sum</code>'],
          solution: SCHROEDER + `\nlet d = schroeder(mystery)\nprint('after 0.1 s:', d[4800], 'dB · after 0.5 s:', d[24000], 'dB')\nir(mystery, 'the mystery room')\n`,
        },
        {
          say: `<p>The start of the curve has the early echoes in it, and the very end bends down because the recording stops. So
            nobody measures the full 60 dB: the <b>T20</b> way takes the stretch from -5 dB to -25 dB, a 20 dB fall, and
            multiplies its time by 3.</p>
            <pre>RT60 = 3 × (time at -25 dB - time at -5 dB)</pre>
            <p>Find the first sample at or under -5 dB, and the first at or under -25 (<code>break</code> leaves the loop early);
            divide samples by <code>SR</code> for seconds.</p>`,
          task: `Finish <code>rt60(h)</code>. How long does the mystery room ring?`,
          code: SCHROEDER + `
function rt60(h) {
  let d = schroeder(h)
  let a = -1, b = -1
  for (let i = 0; i < d.length; i++) {
    // a: the first i with d[i] <= -5. b: the first with d[i] <= -25, then break
  }
  return 3 * (b - a) / SR
}

print('the mystery room rings', rt60(mystery), 'seconds')
ir(mystery, 'the mystery room')
`,
          check: r => attempt(r, () => {
            const v = num(get(r, 'rt60', MYSTERY), 'rt60(mystery)'), want = S.rt60(MYSTERY);
            if (Math.abs(v - want) > 0.02 * want) return `I measure ${f3(want)} s for the mystery room; yours says ${f3(v)}.`;
            const f = S.fdn(0.6, 1.5), w = num(get(r, 'rt60', f), 'rt60');
            return Math.abs(w - S.rt60(f)) < 0.03 ? true : `On another room (an FDN of 0.6 s) yours says ${f3(w)}.`;
          }),
          hints: ['<code>if (a &lt; 0 &amp;&amp; d[i] &lt;= -5) a = i</code> (<code>&amp;&amp;</code> means "and")', '<code>if (d[i] &lt;= -25) { b = i; break }</code>'],
          solution: SCHROEDER + RT60 + `\nprint('the mystery room rings', rt60(mystery), 'seconds')\nir(mystery, 'the mystery room')\n`,
        },
        {
          say: `<p>RT60 says how long a room rings. <b>C50</b> (clarity) says how much of the sound you get early, while it's still
            useful for understanding words: the energy in the first 50 ms against everything after, in dB.</p>
            <pre>C50 = 10 × log10(energy before 50 ms / energy after)</pre>
            <p>Above 0 dB a room is clear (speech is easy); well below, it's washy. A cousin, the <b>DRR</b> (direct-to-reverberant
            ratio), takes just the first few ms: it says how far away the source is.</p>`,
          task: `Write <code>c50(h)</code>.`,
          code: `function c50(h) {
  let k = Math.round(0.05 * SR)     // 50 ms in samples
  let early = 0, late = 0
  // add each h[i] squared to early (i < k) or late
  return 10 * Math.log10(early / late)
}

print('C50 of the mystery room:', c50(mystery), 'dB')
`,
          check: r => attempt(r, () => {
            const v = num(get(r, 'c50', MYSTERY), 'c50(mystery)');
            if (Math.abs(v - S.c50(MYSTERY)) > 0.1) return `I get ${f2(S.c50(MYSTERY))} dB for the mystery room; yours says ${f2(v)}.`;
            const f = S.fdn(0.3, 1);
            return Math.abs(num(get(r, 'c50', f), 'c50') - S.c50(f)) < 0.1 ? true : 'Right for the mystery room, but not for a short FDN: check the split at k.';
          }),
          hints: ['<code>for (let i = 0; i &lt; h.length; i++) {</code>', '<code>if (i &lt; k) early += h[i] * h[i]; else late += h[i] * h[i]</code>'],
          solution: `function c50(h) {\n  let k = Math.round(0.05 * SR)\n  let early = 0, late = 0\n  for (let i = 0; i < h.length; i++) {\n    if (i < k) early += h[i] * h[i]\n    else late += h[i] * h[i]\n  }\n  return 10 * Math.log10(early / late)\n}\n\nprint('C50 of the mystery room:', c50(mystery), 'dB')\n`,
        },
        {
          say: `<p>Now the idea behind Neurogrande's room network: <b>hear a room, then build one like it</b>. Measure the mystery
            room's RT60 with your function, and give the number to your FDN from the last lesson. Its tail should then die
            at the same rate. (Listen to both with <b>▶ plucks in this room</b>: the mystery first, then yours.)</p>
            <p>Neurogrande's <code>Room.h</code> does this <i>blind</i>, from whatever music comes in, with no clap: it waits for a
            loud moment followed by a fall (a "free decay"), fits a line to it for RT60 (and per band, below 500 Hz and above
            2 kHz), takes the first 10 ms against the next 300 ms for DRR, finds the first reflection as a peak in the
            signal's <b>autocorrelation</b> (how alike the sound is to itself, shifted), and guesses the room's size from those
            with Sabine. A small network learns to turn them into the settings of its reverb.</p>`,
          task: `Make <code>copy</code>: an FDN with the mystery room's RT60, 2 seconds long, and show it.`,
          code: JOT + FDN + SCHROEDER + RT60 + `
let rt = 1      // your turn: measure it
let copy = fdn(rt, 2)
print('mystery', rt60(mystery), 's · copy', rt60(copy), 's')
ir(copy, 'my copy of the mystery room')
`,
          check: r => attempt(r, () => {
            const c = r.fns.copy;
            if (!c || typeof c.length !== 'number') return 'Keep let copy = fdn(...) in your code.';
            const t = S.rt60(Float32Array.from(c)), want = S.rt60(MYSTERY);
            return Math.abs(t - want) < 0.1 * want ? true : `Your copy rings ${f2(t)} s, the mystery room ${f2(want)} s. let rt = rt60(mystery)`;
          }),
          hints: ['<code>let rt = rt60(mystery)</code>'],
          solution: JOT + FDN + SCHROEDER + RT60 + `\nlet rt = rt60(mystery)\nlet copy = fdn(rt, 2)\nprint('mystery', rt60(mystery), 's · copy', rt60(copy), 's')\nir(copy, 'my copy of the mystery room')\n`,
        },
        {
          say: `<p>One more look at the two curves.</p>`,
          quiz: { q: 'A room has a C50 of +6 dB. What is it like?', options: ['a cathedral: long and washy', 'clear: most of the sound arrives in the first 50 ms, good for speech', 'silent', 'it has no reflections at all'], answer: 1,
            why: 'Four times as much early energy as late (+6 dB): a classroom, a studio, a small dry room. A cathedral might be -8 dB.',
            wrong: { 0: 'A cathedral has most of its energy late: a negative C50.', 3: 'Some late energy is there, or the C50 would be enormous.' } },
        },
      ],
      outro: `Schroeder's curve, T20, C50, and a copy of a room you only heard. Neurogrande does that blind, every 10 ms.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'wander', title: 'sources that wander', minutes: 15, bench: 'room',
      blurb: 'a random walk on a leash (Ornstein-Uhlenbeck), Neurogrande\'s spring, weather turning the scene',
      steps: [
        {
          view: { sources: 1 },
          say: `<p>A sound that sits still in space soon disappears into the background. A sound that drifts stays alive. But a
            sound that jumps about at random is just nervous.</p>
            <p>The <b>random walk</b> is the start: each moment, take a small random step. Left alone it drifts off forever.
            Put it on a leash and you get the <b>Ornstein-Uhlenbeck</b> walk (OU, 1930): each step, a pull back toward a
            middle (stronger the further away), plus a random push.</p>
            <pre>x = x + θ (mean - x) dt + σ √dt g</pre>
            <p><code>θ</code> (theta) is how strong the leash is, <code>σ</code> (sigma) how strong the pushes, <code>dt</code>
            the time since the last step, and <code>g</code> a bell-curve random number (mostly between -2 and 2). The
            <code>√dt</code> keeps it wandering at the same speed whether you step 30 or 1000 times a second.</p>`,
        },
        {
          view: { sources: 1 },
          say: `<p>The bench gives you <code>gauss()</code> for the random number, and in the check I give my own, so it's fair.</p>`,
          task: `Write <code>ou(x, mean, theta, sigma, dt, g)</code>.`,
          code: `function ou(x, mean, theta, sigma, dt, g) {
  return x
}

let x = 0
for (let i = 0; i < 10; i++) {
  x = ou(x, 0, 0.5, 1, 1 / 30, gauss())
  print(x)
}
`,
          check: r => attempt(r, () => {
            for (const a of [[0, 0, 0.5, 1, 1 / 30, 0.7], [2, 0, 1, 0, 0.1, 0], [-1, 0.5, 0.2, 2, 0.01, -1.3]]) {
              const v = num(get(r, 'ou', ...a), 'ou'), want = S.ou(...a);
              if (Math.abs(v - want) > 1e-9) return `ou(${a.map(f3).join(', ')}) gave ${f3(v)}; I want ${f3(want)}.`;
            }
            return true;
          }),
          hints: ['<code>return x + theta * (mean - x) * dt + sigma * Math.sqrt(dt) * g</code>'],
          solution: OU + `\nlet x = 0\nfor (let i = 0; i < 10; i++) {\n  x = ou(x, 0, 0.5, 1, 1 / 30, gauss())\n  print(x)\n}\n`,
        },
        {
          view: { sources: 1 },
          say: `<p>Now let it move a sound. <code>animate(fn)</code> calls your function about 30 times a second with the time
            <code>t</code> and the step <code>dt</code>. Walk the <i>azimuth</i> with OU, and put the source 2.5 m from you at
            that angle: <code>x = cos</code>, <code>y = sin</code>, the circle from the panning lesson.</p>
            <p>Run it and watch the trail; press <b>◎ listen live</b> to hear it round your head.</p>`,
          task: `Finish the animation: update <code>az</code> with <code>ou</code> (mean 0, theta 0.3, sigma 0.5), then place the source.`,
          code: OU + `
let az = 0
animate((t, dt) => {
  // az = ou(...)
  let s = scene.sources[0], l = scene.listener
  s.x = l.x + 2.5 * Math.cos(az)
  s.y = l.y + 2.5 * Math.sin(az)
})
`,
          check: r => attempt(r, () => {
            if (!r.animations.length) return 'Keep the animate( ) call.';
            const fr = r.tick(300);
            if (fr.error) return 'Your animation stopped with a problem: ' + fr.error;
            const L = r.scene.listener, az = fr.map(f => Math.atan2(f.sources[0].y - L.y, f.sources[0].x - L.x));
            const ds = fr.map(f => Math.hypot(f.sources[0].x - L.x, f.sources[0].y - L.y));
            if (ds.some(d => Math.abs(d - 2.5) > 0.05)) return 'Keep the source 2.5 m from you.';
            const mean = az.reduce((a, b) => a + b, 0) / az.length, sd = Math.sqrt(az.reduce((a, b) => a + (b - mean) ** 2, 0) / az.length);
            if (sd < 0.1) return 'It hardly moves: az = ou(az, 0, 0.3, 0.5, dt, gauss()).';
            let moved = 0;
            for (let i = 1; i < fr.length; i++) moved += Math.hypot(fr[i].sources[0].x - fr[i - 1].sources[0].x, fr[i].sources[0].y - fr[i - 1].sources[0].y);
            return moved / (fr.length - 1) < 0.4 ? true : 'It jumps about: each step should be small (pass dt to ou).';
          }),
          hints: ['<code>az = ou(az, 0, 0.3, 0.5, dt, gauss())</code>'],
          solution: OU + `\nlet az = 0\nanimate((t, dt) => {\n  az = ou(az, 0, 0.3, 0.5, dt, gauss())\n  let s = scene.sources[0], l = scene.listener\n  s.x = l.x + 2.5 * Math.cos(az)\n  s.y = l.y + 2.5 * Math.sin(az)\n})\n`,
        },
        {
          view: { sources: 1 },
          say: `<p>OU moves like a jittery thing. Neurogrande's wander (placeSources in Core.h) gives each source a little
            <b>mass</b>: it keeps a <b>velocity</b> <code>v</code> too. The noise pushes the velocity; a spring pulls the position
            back to the middle; friction slows the velocity. The result swings and glides.</p>
            <pre>v = v + (-1.2 x - 0.8 v) dt + drive √dt g
x = x + v dt</pre>
            <p>The state is two numbers, so the function takes and gives back an object <code>{ x, v }</code>.</p>`,
          task: `Write <code>spring(s, dt, g, drive)</code>.`,
          code: `function spring(s, dt, g, drive) {
  let v = s.v        // your turn: the new velocity
  return { x: s.x + v * dt, v: v }
}

print(spring({ x: 1, v: 0 }, 0.1, 0, 1))
`,
          check: r => attempt(r, () => {
            for (const [s, dt, g, dr] of [[{ x: 1, v: 0 }, 0.1, 0, 1], [{ x: -0.3, v: 0.8 }, 1 / 30, 1.4, 2], [{ x: 0, v: 0 }, 0.01, -2, 0.5]]) {
              const v = get(r, 'spring', s, dt, g, dr), want = S.spring(s, dt, g, dr);
              if (!v || Math.abs(v.x - want.x) > 1e-9 || Math.abs(v.v - want.v) > 1e-9) return `spring(${show(s)}, ${f3(dt)}, ${g}, ${dr}) gave ${show(v)}; I want ${show(want)}.`;
            }
            return true;
          }),
          hints: ['<code>let v = s.v + (-1.2 * s.x - 0.8 * s.v) * dt + drive * Math.sqrt(dt) * g</code>'],
          solution: SPRING + `\nprint(spring({ x: 1, v: 0 }, 0.1, 0, 1))\n`,
        },
        {
          view: { sources: 3 },
          say: `<p>Last, the weather. In Neurogrande the live weather turns the whole scene so the sound comes from where the
            wind comes from: a slow <b>yaw</b> (a turn about the vertical), eased toward the wind's direction over seconds, added to
            every source. In ambisonics that's one <code>rotate</code> of the whole field; here, an angle added to each source.</p>
            <p>Three sources, each on its own spring, spread a third of a circle apart. The yaw eases toward the wind: each
            frame it closes part of the gap, the same easing as the one-pole filter.</p>`,
          task: `Make the scene turn: ease <code>yaw</code> toward <code>wind</code> (by <code>dt * 0.5</code> of the gap each frame), and add <code>yaw</code> to every source's angle. Then listen live.`,
          code: SPRING + RAD + `
let walk = [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }]
let yaw = 0
let wind = rad(120)       // where the wind comes from

animate((t, dt) => {
  // yaw: ease toward wind here
  scene.sources.forEach((s, k) => {
    walk[k] = spring(walk[k], dt, gauss(), 0.6)
    let az = k * rad(120) + walk[k].x
    s.x = scene.listener.x + 2.2 * Math.cos(az)
    s.y = scene.listener.y + 2.2 * Math.sin(az)
  })
})
`,
          check: r => attempt(r, () => {
            if (!r.animations.length) return 'Keep the animate( ) call.';
            if (r.scene.sources.length < 3) return 'I want three sources wandering.';
            const fr = r.tick(300);
            if (fr.error) return 'Your animation stopped with a problem: ' + fr.error;
            const L = r.scene.listener;
            // the scene's turn: each source's angle less its place in the ring (k × 120°), averaged round the circle
            const turn = f => { let x = 0, y = 0; f.sources.slice(0, 3).forEach((s, k) => { const a = Math.atan2(s.y - L.y, s.x - L.x) - k * rad(120); x += Math.cos(a); y += Math.sin(a); }); return Math.atan2(y, x); };
            for (let k = 0; k < 3; k++) { const a = fr[0].sources[k], b = fr[299].sources[k]; if (Math.hypot(a.x - b.x, a.y - b.y) < 0.3) return `Source ${'abc'[k]} hardly moves.`; }
            let late = 0; for (let i = 270; i < 300; i++) late += S.wrapPi(turn(fr[i]) - turn(fr[0])) / 30;
            return deg(late) > 60 ? true : 'The scene doesn\'t turn toward the wind yet: yaw += (wind - yaw) * dt * 0.5, and add yaw to az.';
          }),
          hints: ['<code>yaw += (wind - yaw) * dt * 0.5</code>', '<code>let az = yaw + k * rad(120) + walk[k].x</code>'],
          solution: SPRING + RAD + `\nlet walk = [{ x: 0, v: 0 }, { x: 0, v: 0 }, { x: 0, v: 0 }]\nlet yaw = 0\nlet wind = rad(120)\n\nanimate((t, dt) => {\n  yaw += (wind - yaw) * dt * 0.5\n  scene.sources.forEach((s, k) => {\n    walk[k] = spring(walk[k], dt, gauss(), 0.6)\n    let az = yaw + k * rad(120) + walk[k].x\n    s.x = scene.listener.x + 2.2 * Math.cos(az)\n    s.y = scene.listener.y + 2.2 * Math.sin(az)\n  })\n})\n`,
        },
      ],
      outro: `A walk on a leash, a spring with mass, and the wind turning everything: Neurogrande's wander, and the start of Sondugrande's trajectories. The playground has it all.`,
    },
    ...deepLessons,
    ...stageLessons,
  ],

  playground: { bench: 'room', lang: 'space', file: 'scene.js',
    about: `<p>A scene to pull apart. Everything from the lessons works: <code>scene</code>, <code>animate</code>,
      <code>gauss</code>, <code>random</code>, <code>ir</code>, <code>print</code>. Run it, press <b>◎ listen live</b>
      (headphones), and drag yourself round the room while the sources wander. Each source can have a <code>sound</code>:
      'noise', 'pluck', 'drops', 'clicks' or 'hum'.</p>`,
    starter: `// three sources on Neurogrande's springs, a slow wind turning the scene, one orbiting in a figure-8
const rad = d => d * Math.PI / 180

function spring(s, dt, g, drive) {
  let v = s.v + (-1.2 * s.x - 0.8 * s.v) * dt + drive * Math.sqrt(dt) * g
  return { x: s.x + v * dt, v: v }
}

scene.sources = [
  { x: 6, y: 4, z: 1.6, name: 'a', sound: 'pluck' },
  { x: 5, y: 1.5, z: 1.6, name: 'b', sound: 'drops' },
  { x: 2, y: 3, z: 1.6, name: 'c', sound: 'hum' },
]

let walk = scene.sources.map(() => ({ x: 0, v: 0 }))
let yaw = 0, wind = rad(90)

animate((t, dt) => {
  if (Math.floor(t / 8) % 2) wind = rad(-60); else wind = rad(90)    // the wind changes every 8 s
  yaw += (wind - yaw) * dt * 0.3
  let l = scene.listener
  scene.sources.forEach((s, k) => {
    walk[k] = spring(walk[k], dt, gauss(), 1.2)
    let az = yaw + k * rad(120) + walk[k].x
    let r = 2.4
    if (k === 2) { az = yaw + t * 0.7; r = 1.5 + Math.sin(t * 1.4) }   // c draws loops
    s.x = Math.min(scene.room.x - 0.2, Math.max(0.2, l.x + r * Math.cos(az)))
    s.y = Math.min(scene.room.y - 0.2, Math.max(0.2, l.y + r * Math.sin(az)))
  })
})
`,
  },

  puzzles: [
    { id: 'space-law45', title: 'the -4.5 dB compromise', bench: 'room', lang: 'space', view: { sources: 1, arc: true }, probe: panProbe('pan'), render: panRender('pan'),
      say: '<p>Linear dips 6 dB per speaker in the middle (-3 dB of power), equal-power only 3 dB per speaker (no dip at all in power). Many mixing desks take the middle way: <b>-4.5 dB</b>, the square root of the two laws multiplied together.</p>',
      task: 'Write <code>pan(p)</code> where each gain is <code>√(linear × equal-power)</code>. In the middle each should be about 0.595 (-4.5 dB).',
      code: `function pan(p) {\n  return [1, 1]\n}\n\nprint(pan(0))\n`,
      check: r => attempt(r, () => {
        for (const p of [-1, -0.5, 0, 0.3, 1]) { const v = pair(get(r, 'pan', p), `pan(${p})`), want = S.pan45(p); if (!close(v, want, 0.002)) return `pan(${p}) gave ${show(v)}; I want ${show(want)}.`; }
        return true;
      }),
      hints: ['Work out both: <code>let lin = [(1 - p) / 2, (1 + p) / 2]</code> and the cos/sin pair, then multiply them ear by ear and take <code>Math.sqrt</code>.'],
      solution: `function pan(p) {\n  let a = (p + 1) * Math.PI / 4\n  let l = Math.sqrt((1 - p) / 2 * Math.cos(a))\n  let r = Math.sqrt((1 + p) / 2 * Math.sin(a))\n  return [l, r]\n}\n\nprint(pan(0))\n` },
    { id: 'space-steady', title: 'keep the world still', bench: 'room', lang: 'space', view: { sources: 1, arc: true },
      say: '<p>With head tracking, a headphone renderer knows which way you\'ve turned. When you turn your head left, the whole sound scene must turn <i>right</i> by the same amount, so the sounds stay put in the room.</p>',
      task: 'Write <code>steady(b, head)</code>: the ambisonic signal <code>b</code> [W, Y, Z, X] as heard by a head turned <code>head</code> radians to the left.',
      code: RAD + ENCODE + ROTATE + `\nfunction steady(b, head) {\n  return b\n}\n\n// a sound straight ahead; you turn 90° left: it should now be at your right ear (-90°)\nprint(steady(encode(0, 0), rad(90)), encode(rad(-90), 0))\n`,
      check: r => attempt(r, () => {
        for (const [a, hd] of [[0, 90], [30, -45], [170, 20]]) {
          const v = list(get(r, 'steady', S.encode(rad(a), 0), rad(hd)), 'steady', 4), want = S.encode(rad(a - hd), 0);
          if (!close(v, want, 1e-6)) return `A sound at ${a}° with your head turned ${hd}° should come from ${a - hd}°: ${show(want)}. I got ${show(v)}.`;
        }
        return true;
      }),
      hints: ['Turn the scene the other way: <code>rotate(b, -head)</code>.'],
      solution: RAD + ENCODE + ROTATE + `\nfunction steady(b, head) {\n  return rotate(b, -head)\n}\n\nprint(steady(encode(0, 0), rad(90)), encode(rad(-90), 0))\n` },
    { id: 'space-bounces', title: 'the second bounce', bench: 'room', lang: 'space', view: { sources: 1, images: true }, points: (r, sc) => get(r, 'images2', sc.source || sc.sources[0], sc.room),
      say: '<p>Mirror the mirror rooms and you get the echoes that hit two walls. Along one axis, two bounces off opposite walls land at <code>s + 2L</code> or <code>s - 2L</code>; one bounce off each of two different axes mirrors both coordinates (the corner images).</p>',
      task: 'Write <code>images2(s, room)</code>: all 18 second-order image sources (6 bounce twice along one axis, 12 bounce once on two axes).',
      code: `function images2(s, room) {\n  let out = []\n  return out\n}\n\nprint(images2(scene.sources[0], scene.room).length, 'images')\n`,
      check: r => attempt(r, () => {
        const src = { x: 2, y: 1.5, z: 1.2 }, room = { x: 8, y: 6, z: 3 };
        const want = S.imagesUpTo(src, room, 2).filter(p => p.n === 2);
        return samePoints(get(r, 'images2', src, room), want, 'images2') ? true : 'Same count, but some are in the wrong place. Per axis: once gives -s or 2L - s; twice gives s - 2L or s + 2L.';
      }),
      hints: ['Make a little helper per axis: <code>once = (s, L) => [-s, 2 * L - s]</code> and <code>twice = (s, L) => [s - 2 * L, s + 2 * L]</code>.', 'Then twice on x, on y, on z (2 each), and once on x and y, x and z, y and z (4 each).'],
      solution: `function images2(s, room) {\n  let once = (v, L) => [-v, 2 * L - v]\n  let twice = (v, L) => [v - 2 * L, v + 2 * L]\n  let out = []\n  for (let x of twice(s.x, room.x)) out.push({ x: x, y: s.y, z: s.z })\n  for (let y of twice(s.y, room.y)) out.push({ x: s.x, y: y, z: s.z })\n  for (let z of twice(s.z, room.z)) out.push({ x: s.x, y: s.y, z: z })\n  for (let x of once(s.x, room.x)) for (let y of once(s.y, room.y)) out.push({ x: x, y: y, z: s.z })\n  for (let x of once(s.x, room.x)) for (let z of once(s.z, room.z)) out.push({ x: x, y: s.y, z: z })\n  for (let y of once(s.y, room.y)) for (let z of once(s.z, room.z)) out.push({ x: s.x, y: y, z: z })\n  return out\n}\n\nprint(images2(scene.sources[0], scene.room).length, 'images')\n` },
    { id: 'space-sabine-fit', title: 'tune the walls', bench: 'ir', lang: 'space',
      say: '<p>You want a small studio, 5 × 4 × 2.8 m, to ring 0.35 s. Turn Sabine\'s rule round: what absorption do the walls need?</p>',
      task: 'Write <code>alphaFor(rt60, lx, ly, lz)</code>, the absorption that gives that RT60.',
      code: `function alphaFor(rt60, lx, ly, lz) {\n  return 0\n}\n\nprint(alphaFor(0.35, 5, 4, 2.8))\n`,
      check: r => attempt(r, () => {
        for (const [t, a, b, c] of [[0.35, 5, 4, 2.8], [2, 20, 15, 8], [0.6, 8, 6, 3]]) {
          const v = num(get(r, 'alphaFor', t, a, b, c), 'alphaFor');
          if (Math.abs(S.sabine(a, b, c, v) - t) > 1e-3) return `With alpha ${f3(v)} that ${a} × ${b} × ${c} room rings ${f3(S.sabine(a, b, c, v))} s, not ${t}.`;
        }
        return true;
      }),
      hints: ['RT60 = 0.161 V / (S α), so α = 0.161 V / (S × RT60).'],
      solution: `function alphaFor(rt60, lx, ly, lz) {\n  let V = lx * ly * lz\n  let S = 2 * (lx * ly + lx * lz + ly * lz)\n  return 0.161 * V / (S * rt60)\n}\n\nprint(alphaFor(0.35, 5, 4, 2.8))\n` },
    { id: 'space-dark', title: 'a darker tail (in C)', bench: 'cfdn', lang: 'c', mode: 'audio', seconds: 3,
      say: '<p>Real rooms lose their highs sooner than their lows. Neurogrande puts a one-pole lowpass inside each delay line, so every trip round dulls the sound a little more. Do the same: keep a <code>static float lp[N]</code>, and before writing to a line, let it follow the value: <code>lp[k] += 0.35f * (v - lp[k])</code>; write <code>lp[k]</code> (plus the input) instead.</p>',
      task: 'Add the lowpass to the C FDN. Its tail must get darker over time, and still ring (RT60 between 0.6 and 2 s).',
      code: C_FDN,
      check: r => {
        if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
        if (!r.samples) return r.error || 'No sound came back.';
        const t = S.rt60(r.samples);
        if (!(t > 0.6 && t < 2)) return `It rings ${f2(t)} s: keep it between 0.6 and 2.`;
        const early = S.brightness(r.samples, 0.05 * r.sr, 0.3 * r.sr), late = S.brightness(r.samples, 0.5 * r.sr, 1.0 * r.sr);
        return late < 0.6 * early ? true : `The tail is as bright late as early (${f2(early)} → ${f2(late)}): put the lowpass inside the loop.`;
      },
      hints: ['Under <code>static float g[N];</code> add <code>static float lp[N];</code>', 'In the loop: <code>float v = m[k] * g[k]; lp[k] += 0.35f * (v - lp[k]); line[k][at[k]] = lp[k] + in;</code>'],
      solution: C_FDN.replace('static float g[N];                   /* each line\'s gain (Jot) */', 'static float g[N];                   /* each line\'s gain (Jot) */\nstatic float lp[N];                  /* a one-pole lowpass in each line */')
        .replace('        line[k][at[k]] = m[k] * g[k] + in;\n', '        float v = m[k] * g[k];\n        lp[k] += 0.35f * (v - lp[k]);\n        line[k][at[k]] = lp[k] + in;\n') },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'your code runs and its functions reach the checks', run: async () => {
      const r = runSpace('function pan(p) {\n  return [p, 1 - p]\n}\nlet n = 3');
      const o = r.call('pan', 0.25);
      return r.ok && o.v && o.v[1] === 0.75 && r.fns.n === 3 ? true : JSON.stringify([r.error, o]);
    } },
    { name: 'errors point at the line', run: async () => {
      const r = runSpace('let a = 1\nprint(nope)');
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'the room bench runs, probes and animates silently', run: async ww => {
      const el = document.createElement('div'); const b = roomBench(el, ww, { report() {} });
      const step = { view: { sources: 1 }, probe: panProbe('pan') };
      b.step(step);
      const r = await b.run(PAN_POW + 'animate((t, dt) => { scene.sources[0].x += dt })', step);
      const chips = el.querySelectorAll('.space-chip').length, fr = r.tick(3);
      b.destroy();
      return r.ok && chips >= 4 && fr.length === 3 && Math.abs(fr[2].sources[0].x - fr[0].sources[0].x - 2 / 30) < 1e-6 ? true : `chips ${chips}, ${JSON.stringify(fr)}`;
    } },
    { name: 'the ir bench measures an FDN', run: async ww => {
      const el = document.createElement('div'); const b = irBench(el, ww, {});
      const r = await b.run(JOT + FDN + 'ir(fdn(1, 2))', {});
      b.destroy();
      return r.ok && r.shown && Math.abs(r.shown.rt - 1) < 0.1 ? true : JSON.stringify(r.shown || r.error);
    } },
    { name: 'the reference maths hangs together', run: async () => {
      const g = S.decode(S.encode(rad(45)), SQUARE), sum = g.reduce((a, b) => a + b, 0);
      return Math.abs(sum - 1) < 1e-9 && Math.abs(S.rt60(S.fdn(1.2, 2.5)) - 1.2) < 0.06 && S.imagesUpTo({ x: 1, y: 1, z: 1 }, { x: 5, y: 4, z: 3 }, 2).length === 25 ? true : 'off';
    } },
  ],

  links: [
    ['Zotter & Frank: Ambisonics (an open book)', 'https://link.springer.com/book/10.1007/978-3-030-17207-7'],
    ['Julius O. Smith: feedback delay networks', 'https://ccrma.stanford.edu/~jos/pasp/Feedback_Delay_Networks_FDN.html'],
    ['Brown & Duda: a structural model for binaural sound synthesis (1998)', 'https://doi.org/10.1109/89.709670'],
    ['Allen & Berkley: the image method (1979)', 'https://doi.org/10.1121/1.382599'],
    ['IEM Plug-in Suite: ambisonic encoders and decoders', 'https://plugins.iem.at/'],
    ['MDN: PannerNode (HRTF in the browser)', 'https://developer.mozilla.org/en-US/docs/Web/API/PannerNode'],
  ],
};
